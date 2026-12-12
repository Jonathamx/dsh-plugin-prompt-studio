/**
 * Host half of Prompt Studio.
 *
 * The browser half owns the whole workbench UI. This half exists for one
 * reason: the model call. A Panel runs in the browser and cannot reach
 * `ctx.llm`, so it posts to the three routes below and this module runs the
 * conversation on its behalf.
 *
 * Every route answers JSON. A failure is always `{ ok: false, error }` with a
 * human-readable message, because the UI shows that text to the user rather
 * than a status code.
 */

const ROUTE_PREFIX = '/prompt-studio/api';

/** Hard ceiling for one model reply; the workbench is a short exchange. */
const MAX_TOKENS = 1400;

/** Timeout guard: a hung call must not leave the panel spinning forever. */
const CALL_TIMEOUT_MS = 60_000;

function message(role, content) {
  return { role, content: [{ type: 'text', text: content }] };
}

/**
 * Run one model call and return the complete text.
 *
 * `stream()` yields token deltas; the workbench needs the whole reply before it
 * can parse anything, so this collects text blocks and returns when the stream
 * finishes. An error finish is turned into a thrown Error carrying the provider
 * message, so route handlers have one failure shape to report.
 */
async function complete(ctx, llm, system, history, signal) {
  // Read through the optional-service face: a profile without a default-model
  // owner still serves the routes and reports a clear error instead of failing
  // to activate, so neither dependency may be a hard `inject`.
  const selection = ctx.get('agentDefaultModel')?.currentSelection?.();
  if (!selection || !selection.provider || !selection.model) {
    throw new Error('没有可用的默认模型。请先在设置里选择一个模型。');
  }

  const messages = history.map((turn) => message(turn.role, turn.content));
  const chunks = llm.stream({
    provider: selection.provider,
    model: selection.model,
    system,
    messages,
    maxTokens: MAX_TOKENS,
    signal,
  });

  let text = '';
  let failure = '';
  for await (const chunk of chunks) {
    if (chunk.type === 'text-delta') text += chunk.text;
    else if (chunk.type === 'finish') {
      if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') {
        failure = chunk.reason?.failure?.message || chunk.reason?.kind;
      }
    }
  }

  if (failure) throw new Error(failure);
  if (!text.trim()) throw new Error('模型没有返回内容，请重试。');
  return text;
}

/**
 * Pull the first JSON object out of a model reply.
 *
 * Models wrap JSON in prose or a code fence even when told not to. Rather than
 * fail the whole turn, this finds the outermost balanced object and parses it;
 * a reply with no object at all is a real error the caller should see.
 */
function readJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  if (start === -1) throw new Error('模型返回的不是 JSON。');

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < candidate.length; index += 1) {
    const char = candidate[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        return JSON.parse(candidate.slice(start, index + 1));
      }
    }
  }
  throw new Error('模型返回的 JSON 不完整。');
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (piece) => {
      raw += piece;
      // The workbench never sends more than a few KB; refuse runaway bodies.
      if (raw.length > 200_000) reject(new Error('请求内容过大。'));
    });
    request.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('请求内容不是合法 JSON。'));
      }
    });
    request.on('error', reject);
  });
}

function send(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(body);
}

/**
 * Wrap a handler so every failure becomes readable JSON.
 *
 * The UI distinguishes "the model said something wrong" from "the call broke";
 * both arrive as `error`, and the panel keeps whatever it already had instead
 * of blanking the form.
 */
function route(ctx, handler) {
  return async (request, response) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
    try {
      const body = await readBody(request);
      const result = await handler(body, controller.signal);
      send(response, 200, { ok: true, ...result });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      send(response, 200, { ok: false, error: text });
    } finally {
      clearTimeout(timer);
    }
  };
}

/* ------------------------------------------------------------------ *
 * Prompts
 * ------------------------------------------------------------------ */

/**
 * Classification.
 *
 * The model picks one template id and nothing else. The template list is owned
 * by the client and travels in the request, so adding a template stays a
 * client-side edit; this prompt only has to rank what it is given.
 */
const CLASSIFY_SYSTEM = `你是一个需求分类器。用户会给你一段工作需求的原始描述，你要判断它最接近哪一个模板。

规则：
1. 只输出一个 JSON 对象，不要任何解释、前言或代码围栏。
2. 形如 {"template":"weekly-report","confidence":0.0,"reason":"一句话"}
3. template 必须严格取自给定清单里的 id，不许自创。
4. confidence 是 0 到 1 的小数，表示你的把握。
5. 如果没有任何模板合适，输出 {"template":"generic","confidence":0.0,"reason":"说明为什么都不合适"}。
6. reason 用中文，一句话，说清你看到的判断依据。`;

/**
 * Slot filling.
 *
 * One call covers every slot of the chosen framework. A per-slot call would be
 * one round trip per question, so a five-slot weekly report would take five
 * model calls before the user types anything; this asks once and lets the user
 * walk the answers. The model still answers each slot independently, so its
 * prefill for one slot cannot leak into another.
 */
const ASK_SYSTEM = `你在帮用户填一份固定的写作框架。用户会给你这个框架的全部槽位，以及他的原始描述。

规则：
1. 只输出一个 JSON 对象，不要解释、前言或代码围栏。
2. 形如 {"slots":[{"key":"槽位键","question":"要问用户的一句话","value":"根据原文能推断出的预填内容"}]}
3. slots 必须按给定槽位的顺序，逐个都给出，不许遗漏或新增槽位。key 原样带回。
4. question 必须具体针对这个槽位，一句话，中文，不超过 40 字。不要复述槽位名，要问出真正需要他知道的信息。
5. value 是你从原始描述里已经能确定的内容。推断不出就填空字符串 ""，绝不许编造。
6. 如果原始描述里已经明确写了这个槽位要的内容，把原话整理进 value，question 改成简短的确认语气。
7. 同一个信息不许重复塞进多个槽位，取最合适的那一个。`;

/** Final assembly: slot values into one clean block of text. */
const ASSEMBLE_SYSTEM = `你要把一份已填好的框架整理成一段可以直接使用的需求描述。

规则：
1. 只输出整理后的正文，不要 JSON，不要代码围栏，不要任何说明。
2. 按框架顺序组织，每个槽位用「标签：内容」的形式单独成段。
3. 只使用用户提供的内容，不许编造数据、事实、引用。
4. 空槽位直接省略，不要写「待补充」「暂无」这类占位。
5. 保留用户原话里的关键数字与专有名词，不要改写成本义不明的话。
6. 语言简洁直接，不要客套，不要总结陈词。`;

/* ------------------------------------------------------------------ *
 * Plugin entry
 * ------------------------------------------------------------------ */

export function apply(ctx) {
  // `llm` is a hard dependency: without it there is nothing this plugin does.
  // `agentDefaultModel` stays optional and is read through `ctx.get`, so a
  // profile that has not chosen a model still activates and answers with a
  // readable error instead of leaving the panel dead.
  ctx.inject(['webServer', 'llm'], (webCtx) => {
    const webServer = webCtx.get('webServer');
    const llm = webCtx.get('llm');
    if (!webServer || !llm) return;

    webCtx.effect(() => {
      const disposers = [];

      disposers.push(
        webServer.register({
          kind: 'exact',
          path: `${ROUTE_PREFIX}/classify`,
          handler: route(ctx, async (body, signal) => {
            const raw = String(body.raw || '').trim();
            const templates = Array.isArray(body.templates) ? body.templates : [];
            if (!raw) throw new Error('请先写下你的需求。');
            if (!templates.length) throw new Error('模板清单为空。');

            const catalogue = templates
              .map((item) => `- id:${item.id}｜${item.label}｜适合：${item.when}`)
              .join('\n');

            const text = await complete(
              ctx,
              llm,
              CLASSIFY_SYSTEM,
              [
                {
                  role: 'user',
                  content: `可用模板：\n${catalogue}\n\ngeneric 表示「都不合适」，也请视为选项之一。\n\n用户的需求描述：\n${raw}`,
                },
              ],
              signal
            );

            const parsed = readJson(text);
            const id = String(parsed.template || '').trim();
            const known = templates.some((item) => item.id === id);
            if (!known) {
              throw new Error(`模型返回了未知模板「${id || '空'}」。`);
            }
            return {
              template: id,
              confidence: Number(parsed.confidence) || 0,
              reason: String(parsed.reason || ''),
            };
          }),
        })
      );

      disposers.push(
        webServer.register({
          kind: 'exact',
          path: `${ROUTE_PREFIX}/ask`,
          handler: route(ctx, async (body, signal) => {
            const raw = String(body.raw || '').trim();
            const template = body.template;
            if (!template) throw new Error('缺少模板信息。');

            const filled = body.filled && typeof body.filled === 'object' ? body.filled : {};
            const slots = template.slots || [];
            if (!slots.length) throw new Error('模板里没有槽位。');

            const listing = slots
              .map((slot) => {
                const value = String(filled[slot.key] || '').trim();
                const state = value ? `已填：${value}` : slot.required ? '必填' : '可选';
                return `- ${slot.key}｜${slot.label}｜${state}｜要什么：${slot.hint}`;
              })
              .join('\n');

            const text = await complete(
              ctx,
              llm,
              ASK_SYSTEM,
              [
                {
                  role: 'user',
                  content: `框架：${template.label}\n\n全部槽位：\n${listing}\n\n用户的原始描述：\n${raw}`,
                },
              ],
              signal
            );

            const parsed = readJson(text);
            const answers = Array.isArray(parsed.slots) ? parsed.slots : [];
            // Answer in the framework's own order, keeping only real slots, so a
            // model that reorders or invents a key cannot corrupt the draft.
            const ordered = slots.map((slot) => {
              const hit = answers.find((entry) => String(entry?.key || '') === slot.key);
              return {
                key: slot.key,
                question: String(hit?.question || '').trim() || `请补充「${slot.label}」`,
                value: String(hit?.value || '').trim(),
              };
            });

            return { slots: ordered };
          }),
        })
      );

      disposers.push(
        webServer.register({
          kind: 'exact',
          path: `${ROUTE_PREFIX}/assemble`,
          handler: route(ctx, async (body, signal) => {
            const template = body.template;
            if (!template) throw new Error('缺少模板信息。');
            const filled = body.filled && typeof body.filled === 'object' ? body.filled : {};

            const ordered = (template.slots || [])
              .map((slot) => {
                const value = String(filled[slot.key] || '').trim();
                return value ? `${slot.label}：${value}` : '';
              })
              .filter(Boolean);

            if (!ordered.length) throw new Error('还没有填写任何内容。');

            const text = await complete(
              ctx,
              llm,
              ASSEMBLE_SYSTEM,
              [
                {
                  role: 'user',
                  content: `框架：${template.label}\n\n已填内容：\n${ordered.join('\n')}`,
                },
              ],
              signal
            );
            return { text: text.trim() };
          }),
        })
      );

      return () => {
        for (const dispose of disposers) {
          try {
            dispose();
          } catch {
            /* One failed disposer must not strand the rest. */
          }
        }
      };
    }, 'prompt-studio: model routes');
  });
}
