window.__ModuleLoader__.load({
  id: '@local/dsh-plugin-prompt-studio',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useRef, useCallback } = React;

    const PANEL_ID = 'prompt-studio';
    const STORAGE_KEY = 'dsh.promptStudio.v2';

    /* ------------------------------------------------------------------ *
     * Fixed frameworks
     *
     * This block is the product. The model never invents structure: it picks
     * one of these, then fills the slots. Editing this array is how you change
     * the workbench.
     *
     * `required: true` blocks the step until answered. Keep it to two or three;
     * every extra required slot is another question between the user and a
     * finished result.
     * ------------------------------------------------------------------ */

    const TEMPLATES = [
      {
        id: 'weekly-report',
        label: '周报 / 日报 / 月报',
        when: '向上下级汇报一段时间做了什么、出了什么问题、下一步怎么办',
        slots: [
          { key: 'period', label: '汇报周期', hint: '这一期覆盖的时间范围，例如「本周」「11 月」「上两周」', required: true },
          { key: 'focus', label: '本期主线', hint: '这段时间最主要的一件或两件事，以及它现在的状态', required: true, placeholder: '例：会员体系改版上线，目前 3 个已知问题待解' },
          { key: 'numbers', label: '关键数字', hint: '能说明成果的数据，要具体、可核对；没有就留空', required: false, placeholder: '例：上线门店 1200 家，日均访问 8.6 万，转化 +12%' },
          { key: 'problems', label: '遇到的问题', hint: '卡住的地方、风险和它影响的范围', required: true, placeholder: '例：老会员迁移时积分对不上，影响约 3000 人' },
          { key: 'next', label: '下一步计划', hint: '接下来要做什么、谁做、什么时候有结果', required: false, placeholder: '例：下周三前完成积分补差，负责人 张三' },
        ],
      },
      {
        id: 'proposal',
        label: '方案 / 规划',
        when: '提出一个要做的事、怎么落地、需要什么资源',
        slots: [
          { key: 'goal', label: '要解决的问题', hint: '这个方案针对的具体问题或机会，一句话', required: true },
          { key: 'background', label: '当前状况', hint: '跟这个方案有关的现状、已有尝试、约束条件', required: false },
          { key: 'approach', label: '怎么做', hint: '方案的核心做法、分几个阶段、每阶段交付什么', required: true },
          { key: 'resources', label: '需要什么', hint: '人力、预算、数据、外部配合等资源需求', required: false },
          { key: 'risk', label: '风险与取舍', hint: '主要风险、放弃的替代方案、以及为什么这么选', required: false },
        ],
      },
      {
        id: 'review',
        label: '复盘 / 总结',
        when: '一件事结束后回头看做得怎么样、学到什么',
        slots: [
          { key: 'event', label: '复盘对象', hint: '复盘哪件事，起止时间', required: true },
          { key: 'result', label: '实际结果', hint: '和预期相比的差距，带具体数字', required: true },
          { key: 'cause', label: '原因分析', hint: '结果好或坏的关键原因，区分主客观', required: true },
          { key: 'lesson', label: '下一步动作', hint: '沉淀成什么规则，下次怎么做', required: false },
        ],
      },
      {
        id: 'email',
        label: '邮件 / 消息',
        when: '给某个人或一群人发一封有明确目的话',
        slots: [
          { key: 'recipient', label: '发给谁', hint: '收件人是谁、和你的关系、他关心什么', required: true },
          { key: 'intent', label: '要达成什么', hint: '这封邮件最想让对方做的一件事', required: true },
          { key: 'facts', label: '必须说清的事实', hint: '关键时间、金额、承诺、已发生的事', required: false },
          { key: 'tone', label: '语气要求', hint: '该正式还是松弛、要硬还是要软、有什么忌讳', required: false },
        ],
      },
      {
        id: 'minutes',
        label: '会议纪要',
        when: '把一场会的讨论和结论记下来给参会者或没参会的人看',
        slots: [
          { key: 'subject', label: '会议主题', hint: '讨论的是什么议题，谁召集的', required: true },
          { key: 'conclusions', label: '达成的结论', hint: '会上一共定了哪些事，逐条写', required: true },
          { key: 'actions', label: '待办与责任人', hint: '要做的事、谁负责、什么时候完成', required: true },
          { key: 'open', label: '未决事项', hint: '还没定下来、需要下次再议的问题', required: false },
        ],
      },
      {
        id: 'report',
        label: '汇报材料 / PPT',
        when: '给上级或外部做一次正式汇报，需要有结构和说服力',
        slots: [
          { key: 'audience', label: '讲给谁听', hint: '听众是谁、他们的决策权、他们已经知道什么', required: true },
          { key: 'message', label: '一句话结论', hint: '如果只能记住一件事，你希望他们记住什么', required: true },
          { key: 'evidence', label: '支撑依据', hint: '数据、案例、对比，能证明结论的材料', required: true },
          { key: 'ask', label: '需要他们做什么', hint: '要资源、要拍板、还是要知情', required: false },
        ],
      },
      {
        id: 'discussion',
        label: '讨论 / 讨主意',
        when: '自己没想清楚，想让人帮你想、给建议、做取舍',
        slots: [
          { key: 'situation', label: '现在的情况', hint: '背景事实，包括你的位置和限制', required: true },
          { key: 'questions', label: '想讨论的问题', hint: '逐条列出你真正想不明白的地方', required: true },
          { key: 'options', label: '已有的想法', hint: '你想到过的做法，以及为什么还没定', required: false },
          { key: 'angles', label: '希望从哪些角度分析', hint: '例如业务价值、可行性、风险、组织影响', required: false },
        ],
      },
      {
        id: 'generic',
        label: '其他 / 通用',
        when: '不属于上面任何一类，或者自己也不确定属于哪类',
        slots: [
          { key: 'goal', label: '想让我做什么', hint: '最终要交付的东西是什么', required: true },
          { key: 'context', label: '相关背景', hint: '做这件事需要知道的事实、限制和已有材料', required: true },
          { key: 'requirements', label: '具体要求', hint: '格式、篇幅、必须包含或必须避免的内容', required: false },
        ],
      },
    ];

    function findTemplate(id) {
      return TEMPLATES.find((item) => item.id === id) || null;
    }

    function catalogue() {
      return TEMPLATES.map((item) => ({ id: item.id, label: item.label, when: item.when }));
    }

    function emptyValues(template) {
      const values = {};
      for (const slot of template?.slots || []) values[slot.key] = '';
      return values;
    }

    /** Slots that still block leaving the filling step. */
    function missingRequired(template, values) {
      return (template?.slots || []).filter(
        (slot) => slot.required && !String(values?.[slot.key] || '').trim()
      );
    }

    /* ------------------------------------------------------------------ *
     * Host calls
     *
     * The browser half cannot reach `ctx.llm`; the Host half owns the model
     * call behind these three routes. Every reply is `{ ok, ... }`, and a
     * failure keeps whatever the user already typed.
     * ------------------------------------------------------------------ */

    const API = '/prompt-studio/api';

    async function callModel(path, payload) {
      let response;
      try {
        response = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch (error) {
        throw new Error('连不上后台，请确认 Harness 还在运行。');
      }
      if (!response.ok) {
        throw new Error('后台返回了 ' + response.status + '，请重试。');
      }
      let data;
      try {
        data = await response.json();
      } catch (error) {
        throw new Error('后台返回的不是有效数据。');
      }
      if (!data || data.ok !== true) {
        throw new Error((data && data.error) || '模型调用失败。');
      }
      return data;
    }

    /* ------------------------------------------------------------------ *
     * Draft persistence
     * ------------------------------------------------------------------ */

    function createInitialDraft() {
      return {
        raw: '',
        stage: 'intake',
        templateId: '',
        reason: '',
        confidence: 0,
        templatePicked: false,
        values: {},
        questions: {},
        slotIndex: 0,
        draftText: '',
        finalText: '',
      };
    }

    function readDraft() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return createInitialDraft();
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return createInitialDraft();
        const draft = createInitialDraft();
        if (typeof parsed.raw === 'string') draft.raw = parsed.raw.slice(0, 20000);
        if (typeof parsed.templateId === 'string') draft.templateId = parsed.templateId;
        if (typeof parsed.reason === 'string') draft.reason = parsed.reason;
        if (Number.isFinite(parsed.confidence)) draft.confidence = parsed.confidence;
        if (parsed.templatePicked === true) draft.templatePicked = true;
        if (parsed.values && typeof parsed.values === 'object') {
          draft.values = {};
          for (const key of Object.keys(parsed.values)) {
            if (typeof parsed.values[key] === 'string') draft.values[key] = parsed.values[key].slice(0, 20000);
          }
        }
        if (parsed.questions && typeof parsed.questions === 'object') {
          draft.questions = {};
          for (const key of Object.keys(parsed.questions)) {
            if (typeof parsed.questions[key] === 'string') draft.questions[key] = parsed.questions[key].slice(0, 2000);
          }
        }
        if (Number.isFinite(parsed.slotIndex)) draft.slotIndex = Math.max(0, Math.floor(parsed.slotIndex));
        if (typeof parsed.draftText === 'string') draft.draftText = parsed.draftText.slice(0, 40000);
        if (typeof parsed.finalText === 'string') draft.finalText = parsed.finalText.slice(0, 40000);
        if (['intake', 'classify', 'fill', 'review'].includes(parsed.stage)) draft.stage = parsed.stage;
        // A stored draft pointing at a framework that no longer exists must not
        // strand the page on an empty step.
        if (draft.templatePicked && !findTemplate(draft.templateId)) {
          return Object.assign(createInitialDraft(), { raw: draft.raw });
        }
        return draft;
      } catch (error) {
        return createInitialDraft();
      }
    }

    function writeDraft(draft) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
      } catch (error) {
        /* Private mode or quota: the draft simply stays in memory. */
      }
    }

    /* ------------------------------------------------------------------ *
     * Styles
     * ------------------------------------------------------------------ */

    const CSS = [
      '.ps-root{position:relative;box-sizing:border-box;height:100%;min-height:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:1.6;overflow:hidden;padding-top:var(--dsh-frame-top-clearance,0px)}',
      '.ps-root,.ps-root *{box-sizing:border-box}',
      '.ps-dragband{position:absolute;inset:0 0 auto;height:var(--dsh-frame-top-clearance,0px);z-index:5}',
      '.ps-root button{font-family:inherit}',
      '.ps-root button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.ps-header{flex:none;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 22px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.ps-brand{display:flex;align-items:center;gap:12px;min-width:0}',
      '.ps-brand-mark{width:34px;height:34px;flex:none;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}',
      '.ps-title{font-size:15px;font-weight:600;letter-spacing:.01em}',
      '.ps-subtitle{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ps-header-actions{display:flex;align-items:center;gap:8px;flex:none}',
      '.ps-confirm{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.ps-scroll{flex:1;min-height:0;overflow-y:auto;padding:28px 32px 24px}',
      '.ps-shell{max-width:760px;margin:0 auto}',
      '.ps-eyebrow{display:inline-block;font-size:11px;letter-spacing:.08em;color:var(--dsw-alias-brand-primary);font-weight:600}',
      '.ps-shell h1{font-size:28px;line-height:1.32;letter-spacing:-.01em;margin:10px 0 12px;font-weight:650}',
      '.ps-shell h2{font-size:21px;line-height:1.35;margin:8px 0;font-weight:650}',
      '.ps-lead{color:var(--dsw-alias-label-secondary);font-size:13px;margin:0 0 20px;max-width:640px}',
      '.ps-box{border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:6px}',
      '.ps-box:focus-within{border-color:var(--dsw-alias-brand-primary)}',
      '.ps-textarea{width:100%;border:none;background:transparent;color:var(--dsw-alias-label-primary);padding:12px;font-family:inherit;font-size:14px;line-height:1.8;resize:vertical;display:block}',
      '.ps-textarea:focus{outline:none}',
      '.ps-textarea::placeholder{color:var(--dsw-alias-label-secondary);opacity:.75}',
      '.ps-foot{display:flex;justify-content:space-between;gap:12px;padding:6px 12px 8px;font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.ps-error{color:var(--dsw-alias-state-error-primary)}',
      '.ps-actions{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin:16px 0 24px}',
      '.ps-primary{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--dsw-alias-button-primary-fill);background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-radius:9px;padding:7px 14px;font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap}',
      '.ps-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover)}',
      '.ps-primary:disabled{opacity:.45;cursor:not-allowed}',
      '.ps-ghost{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);border-radius:9px;padding:6px 11px;font-size:12px;cursor:pointer}',
      '.ps-ghost:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}',
      '.ps-ghost:disabled{opacity:.4;cursor:not-allowed}',
      '.ps-link{border:none;background:transparent;color:var(--dsw-alias-brand-primary);font-size:12px;cursor:pointer;padding:2px 0}',
      '.ps-link:hover{text-decoration:underline}',
      '.ps-steps{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:20px}',
      '.ps-step{display:inline-flex;align-items:center;gap:7px;padding:4px 10px 4px 5px;border-radius:999px;border:1px solid transparent;color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.ps-step[data-state="current"]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}',
      '.ps-step[data-state="done"]{color:var(--dsw-alias-label-primary)}',
      '.ps-step-dot{width:18px;height:18px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}',
      '.ps-step[data-state="current"] .ps-step-dot{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}',
      '.ps-step[data-state="done"] .ps-step-dot{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}',
      '.ps-card{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;padding:16px;margin:0 0 16px;background:var(--dsw-alias-bg-layer-1)}',
      '.ps-result-head{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600}',
      '.ps-spark{color:var(--dsw-alias-brand-primary)}',
      '.ps-result-note{margin-left:auto;font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary)}',
      '.ps-result-text{margin:8px 0 0;font-size:13px;line-height:1.7}',
      '.ps-tpl-list{display:flex;flex-direction:column;gap:8px;margin:4px 0 8px}',
      '.ps-tpl{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;cursor:pointer}',
      '.ps-tpl:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}',
      '.ps-tpl[data-on="true"]{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}',
      '.ps-tpl-mark{flex:none;width:18px;height:18px;border-radius:50%;border:1px solid var(--dsw-alias-border-l2);display:inline-flex;align-items:center;justify-content:center;font-size:10px;margin-top:1px}',
      '.ps-tpl[data-on="true"] .ps-tpl-mark{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}',
      '.ps-tpl-body{min-width:0;flex:1}',
      '.ps-tpl-label{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary)}',
      '.ps-tpl-when{font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:2px}',
      '.ps-slot{margin:0 0 18px}',
      '.ps-slot-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:6px}',
      '.ps-slot-label{font-size:13px;font-weight:600}',
      '.ps-slot-flag{font-size:10px;font-weight:400;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);border-radius:4px;padding:0 4px}',
      '.ps-slot-flag[data-required="true"]{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}',
      '.ps-slot-ask{font-size:12px;color:var(--dsw-alias-label-secondary);margin-bottom:6px}',
      '.ps-input{width:100%;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:9px 12px;font-family:inherit;font-size:13px;line-height:1.7;resize:vertical}',
      '.ps-input:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px;border-color:transparent}',
      '.ps-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.75}',
      '.ps-doc{margin:0;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace;font-size:12px;line-height:1.75;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}',
      '.ps-progress{display:flex;align-items:center;gap:10px;margin:0 0 18px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.ps-meter{flex:1;height:5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}',
      '.ps-meter span{display:block;height:100%;background:var(--dsw-alias-brand-primary);border-radius:999px;transition:width .25s ease}',
      '.ps-busy{display:inline-flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.ps-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-brand-primary);animation:ps-pulse 1.1s ease-in-out infinite}',
      '@keyframes ps-pulse{0%,100%{opacity:.25}50%{opacity:1}}',
      '.ps-nav{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 22px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}',
      '.ps-btn-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.ps-empty{border:1px dashed var(--dsw-alias-border-l2);border-radius:14px;padding:26px 20px;text-align:center;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base)}',
      '.ps-empty-glyph{font-size:22px;color:var(--dsw-alias-brand-primary)}',
      '.ps-empty p{margin:8px 0 0;font-size:12px}',
      '.ps-toast{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-size:12px;padding:7px 12px;border-radius:999px;white-space:nowrap}',
      '.ps-warn{margin:0 0 16px;padding:10px 12px;border:1px solid var(--dsw-alias-state-warn-primary);border-radius:10px;font-size:12px;color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent)}',
      '@media (max-width:860px){.ps-scroll{padding:20px 16px}.ps-shell h1{font-size:23px}.ps-shell h2{font-size:19px}}',
    ].join('');

    /* ------------------------------------------------------------------ *
     * Icons
     * ------------------------------------------------------------------ */

    function StudioGlyph({ size }) {
      const edge = typeof size === 'number' ? size : 20;
      return h(
        'svg',
        {
          width: edge,
          height: edge,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5z' }),
        h('path', { d: 'M8 8h8M8 11h5' }),
        h('path', { d: 'M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z' })
      );
    }

    function SidebarIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 20;
      return h(
        'span',
        { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }, 'data-dsh-plugin': 'prompt-studio' },
        h(StudioGlyph, { size })
      );
    }

    /* ------------------------------------------------------------------ *
     * Workbench
     * ------------------------------------------------------------------ */

    const STEPS = [
      { id: 'intake', label: '原始描述' },
      { id: 'classify', label: '确认框架' },
      { id: 'fill', label: '填写框架' },
      { id: 'review', label: '确认输出' },
    ];

    const STEP_INDEX = { intake: 0, classify: 1, fill: 2, review: 3 };

    function PromptStudioPage() {
      const [draft, setDraft] = useState(readDraft);
      const [busy, setBusy] = useState('');
      const [error, setError] = useState('');
      const [confirmReset, setConfirmReset] = useState(false);
      const [copied, setCopied] = useState(false);
      const copyTimer = useRef(0);
      const scrollRef = useRef(null);

      const template = useMemo(() => findTemplate(draft.templateId), [draft.templateId]);

      useEffect(() => {
        writeDraft(draft);
      }, [draft]);

      useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
        setError('');
      }, [draft.stage]);

      useEffect(
        () => () => {
          if (copyTimer.current) clearTimeout(copyTimer.current);
        },
        []
      );

      const patch = useCallback((next) => {
        setDraft((previous) => Object.assign({}, previous, typeof next === 'function' ? next(previous) : next));
      }, []);

      function reset() {
        if (copyTimer.current) clearTimeout(copyTimer.current);
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch (error) {}
        setDraft(createInitialDraft());
        setConfirmReset(false);
        setCopied(false);
        setError('');
        setBusy('');
      }

      /* --- step 1: classify ------------------------------------------------ */

      async function classify() {
        const raw = draft.raw.trim();
        if (!raw) {
          setError('先写下你想让 AI 做的事。');
          return;
        }
        setBusy('judging');
        setError('');
        try {
          const result = await callModel(API + '/classify', { raw, templates: catalogue() });
          patch({
            stage: 'classify',
            templateId: result.template,
            reason: result.reason || '',
            confidence: result.confidence || 0,
            templatePicked: false,
          });
        } catch (failure) {
          // Keep the raw text; only the step changes so the user can retry.
          setError(failure.message);
        } finally {
          setBusy('');
        }
      }

      /* --- step 2 → 3: fill ------------------------------------------------- */

      async function beginFill(templateId) {
        const chosen = findTemplate(templateId);
        if (!chosen) return;
        const kept = emptyValues(chosen);
        for (const slot of chosen.slots) {
          const previous = draft.values[slot.key];
          if (typeof previous === 'string') kept[slot.key] = previous;
        }
        patch({ stage: 'fill', templateId, templatePicked: true, values: kept, slotIndex: 0 });
        await prefill(chosen, kept);
      }

      async function prefill(chosen, values) {
        setBusy('filling');
        setError('');
        try {
          const result = await callModel(API + '/ask', {
            raw: draft.raw,
            template: { id: chosen.id, label: chosen.label, slots: chosen.slots },
            filled: values,
          });
          const questions = {};
          const next = Object.assign({}, values);
          for (const entry of result.slots || []) {
            if (!entry || typeof entry.key !== 'string') continue;
            questions[entry.key] = entry.question || '';
            // Never overwrite what the user already typed with a model guess.
            if (!String(next[entry.key] || '').trim() && entry.value) next[entry.key] = entry.value;
          }
          patch({ values: next, questions });
        } catch (failure) {
          // The framework is still usable without model prefill: the slots have
          // their own placeholders and hints.
          setError(failure.message);
        } finally {
          setBusy('');
        }
      }

      function setSlot(key, value) {
        patch((previous) => ({ values: Object.assign({}, previous.values, { [key]: value }) }));
        if (error) setError('');
      }

      /* --- step 3 → 4: assemble -------------------------------------------- */

      async function assemble() {
        if (!template) return;
        const missing = missingRequired(template, draft.values);
        if (missing.length) {
          setError('还有必填项没填：' + missing.map((slot) => slot.label).join('、'));
          return;
        }
        setBusy('assembling');
        setError('');
        try {
          const result = await callModel(API + '/assemble', {
            template: { id: template.id, label: template.label, slots: template.slots },
            filled: draft.values,
          });
          patch({ stage: 'review', finalText: result.text || '', draftText: result.text || '' });
        } catch (failure) {
          setError(failure.message);
        } finally {
          setBusy('');
        }
      }

      /* --- final ------------------------------------------------------------ */

      async function copyFinal() {
        const text = draft.finalText;
        if (!text) return;
        let ok = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            ok = true;
          }
        } catch (error) {}
        if (copyTimer.current) clearTimeout(copyTimer.current);
        if (ok) {
          setCopied(true);
          copyTimer.current = setTimeout(() => setCopied(false), 1800);
        } else {
          setError('复制失败，请手动选中文本复制。');
        }
      }

      const stepState = (id) => {
        const index = STEP_INDEX[id];
        const current = STEP_INDEX[draft.stage] ?? 0;
        if (index === current) return 'current';
        return index < current ? 'done' : 'todo';
      };

      /* --- views ------------------------------------------------------------ */

      function renderSteps() {
        return h(
          'div',
          { className: 'ps-steps', 'aria-label': '流程步骤' },
          STEPS.map((step, index) =>
            h(
              'span',
              { key: step.id, className: 'ps-step', 'data-state': stepState(step.id) },
              h('span', { className: 'ps-step-dot' }, stepState(step.id) === 'done' ? '✓' : String(index + 1)),
              h('span', null, step.label)
            )
          )
        );
      }

      function renderIntake() {
        return h(
          'section',
          null,
          h('span', { className: 'ps-eyebrow' }, '第一步 · 原始描述'),
          h('h1', null, '把想法直接倒出来，', h('br'), '我来判断它属于哪一类。'),
          h('p', { className: 'ps-lead' }, '不用组织语言，把要做的事、背景、限制一口气写完。接下来我会先判断这是哪一类需求，套上对应的固定框架，再逐项问你缺的东西。'),
          h(
            'div',
            { className: 'ps-box' },
            h('textarea', {
              className: 'ps-textarea',
              rows: 8,
              value: draft.raw,
              autoFocus: true,
              spellCheck: false,
              placeholder: '例如：帮我写个这周的周报，会员体系改版上线的事，老板周一要看，重点说上线后的数据和遇到的问题……',
              onChange: (event) => {
                patch({ raw: event.target.value });
                if (error) setError('');
              },
            }),
            h(
              'div',
              { className: 'ps-foot' },
              h('span', null, draft.raw.trim().length + ' 字'),
              h('span', null, '草稿自动保存在本机')
            )
          ),
          error ? h('p', { className: 'ps-error', role: 'alert' }, error) : null,
          h(
            'div',
            { className: 'ps-actions' },
            h(
              'button',
              { type: 'button', className: 'ps-primary', onClick: classify, disabled: busy === 'judging' || !draft.raw.trim() },
              busy === 'judging' ? h('span', { className: 'ps-busy' }, h('span', { className: 'ps-dot' }), '正在判断属于哪一类…') : '开始整理 →'
            )
          )
        );
      }

      function renderClassify() {
        return h(
          'section',
          null,
          h('span', { className: 'ps-eyebrow' }, '第二步 · 确认框架'),
          h('h2', null, '我觉得这属于：' + (template ? template.label : '未识别')),
          draft.reason
            ? h(
                'div',
                { className: 'ps-card' },
                h('div', { className: 'ps-result-head' }, h('span', { className: 'ps-spark' }, '✦'), h('span', null, '判断依据'), h('span', { className: 'ps-result-note' }, '模型判断，可以改')),
                h('p', { className: 'ps-result-text' }, draft.reason)
              )
            : null,
          h('p', { className: 'ps-lead' }, '选一个最接近的框架。框架决定接下来问你哪几项，选错了随时能换。'),
          h(
            'div',
            { className: 'ps-tpl-list', role: 'radiogroup', 'aria-label': '选择框架' },
            TEMPLATES.map((item) =>
              h(
                'button',
                {
                  key: item.id,
                  type: 'button',
                  className: 'ps-tpl',
                  role: 'radio',
                  'aria-checked': draft.templateId === item.id,
                  'data-on': draft.templateId === item.id ? 'true' : 'false',
                  onClick: () => patch({ templateId: item.id }),
                },
                h('span', { className: 'ps-tpl-mark' }, draft.templateId === item.id ? '●' : ''),
                h('span', { className: 'ps-tpl-body' }, h('span', { className: 'ps-tpl-label' }, item.label), h('span', { className: 'ps-tpl-when' }, item.when))
              )
            )
          ),
          error ? h('p', { className: 'ps-error', role: 'alert' }, error) : null,
          h(
            'div',
            { className: 'ps-btn-row' },
            h(
              'button',
              { type: 'button', className: 'ps-link', onClick: () => patch({ stage: 'intake' }) },
              '← 改原文'
            )
          )
        );
      }

      function renderFill() {
        if (!template) return null;
        const slots = template.slots;
        const filled = slots.filter((slot) => String(draft.values[slot.key] || '').trim()).length;
        const percent = Math.round((filled / slots.length) * 100);
        return h(
          'section',
          null,
          h('span', { className: 'ps-eyebrow' }, '第三步 · 填写框架'),
          h('h2', null, template.label),
          h(
            'div',
            { className: 'ps-progress' },
            h('span', null, '已填 ' + filled + '/' + slots.length),
            h('div', { className: 'ps-meter', 'aria-hidden': true }, h('span', { style: { width: percent + '%' } })),
            h('span', null, percent + '%')
          ),
          busy === 'filling'
            ? h('p', { className: 'ps-busy' }, h('span', { className: 'ps-dot' }), '正在根据你的原文预填…')
            : null,
          busy !== 'filling' && error ? h('p', { className: 'ps-error', role: 'alert' }, error) : null,
          slots.map((slot) =>
            h(
              'div',
              { className: 'ps-slot', key: slot.key },
              h(
                'div',
                { className: 'ps-slot-head' },
                h('label', { className: 'ps-slot-label', htmlFor: 'ps-slot-' + slot.key }, slot.label),
                h('span', { className: 'ps-slot-flag', 'data-required': slot.required ? 'true' : 'false' }, slot.required ? '必填' : '可跳过')
              ),
              draft.questions[slot.key] ? h('div', { className: 'ps-slot-ask' }, draft.questions[slot.key]) : null,
              h('textarea', {
                id: 'ps-slot-' + slot.key,
                className: 'ps-input',
                rows: 3,
                value: draft.values[slot.key] || '',
                spellCheck: false,
                placeholder: slot.placeholder || slot.hint,
                onChange: (event) => setSlot(slot.key, event.target.value),
              })
            )
          ),
          h(
            'div',
            { className: 'ps-btn-row' },
            h('button', { type: 'button', className: 'ps-ghost', onClick: () => patch({ stage: 'classify' }) }, '← 换框架'),
            h(
              'button',
              { type: 'button', className: 'ps-link', onClick: () => prefill(template, draft.values), disabled: busy === 'filling' },
              '重新预填'
            )
          )
        );
      }

      function renderReview() {
        const text = draft.finalText || '';
        return h(
          'section',
          null,
          h('span', { className: 'ps-eyebrow' }, '第四步 · 确认输出'),
          h('h2', null, '整理完成，确认一下'),
          h('p', { className: 'ps-lead' }, '这是可以直接粘给模型的需求描述。不满意可以直接在框里改，改完复制就行。'),
          h('textarea', {
            className: 'ps-input',
            rows: 14,
            value: text,
            spellCheck: false,
            style: { fontFamily: 'ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace', fontSize: 12, lineHeight: 1.75 },
            onChange: (event) => patch({ finalText: event.target.value }),
          }),
          text.length ? h('p', { className: 'ps-foot' }, h('span', null, text.length + ' 字符')) : null,
          error ? h('p', { className: 'ps-error', role: 'alert' }, error) : null,
          h(
            'div',
            { className: 'ps-btn-row' },
            h('button', { type: 'button', className: 'ps-ghost', onClick: () => patch({ stage: 'fill' }) }, '← 继续改内容'),
            h('button', { type: 'button', className: 'ps-link', onClick: assemble, disabled: busy === 'assembling' }, '重新整理'),
            h(
              'button',
              { type: 'button', className: 'ps-primary', onClick: copyFinal, disabled: !text.trim() },
              copied ? '已复制 ✓' : '复制结果'
            )
          )
        );
      }

      function renderBody() {
        if (draft.stage === 'classify') return renderClassify();
        if (draft.stage === 'fill') return renderFill();
        if (draft.stage === 'review') return renderReview();
        return renderIntake();
      }

      const header = h(
        'header',
        { className: 'ps-header' },
        h(
          'div',
          { className: 'ps-brand' },
          h('span', { className: 'ps-brand-mark' }, h(StudioGlyph, { size: 19 })),
          h(
            'div',
            { style: { minWidth: 0 } },
            h('div', { className: 'ps-title' }, '表达整理'),
            h('div', { className: 'ps-subtitle' }, '模型判断类型，套固定框架，逐项补齐')
          )
        ),
        h(
          'div',
          { className: 'ps-header-actions' },
          confirmReset
            ? h(
                'div',
                { className: 'ps-confirm' },
                h('span', null, '确定清空当前内容？'),
                h('button', { type: 'button', className: 'ps-link', onClick: reset }, '确定'),
                h('button', { type: 'button', className: 'ps-link', onClick: () => setConfirmReset(false) }, '取消')
              )
            : h(
                'button',
                {
                  type: 'button',
                  className: 'ps-ghost',
                  onClick: () => setConfirmReset(true),
                  disabled: !draft.raw.trim() && draft.stage === 'intake',
                },
                '重新开始'
              )
        )
      );

      const nav = h(
        'div',
        { className: 'ps-nav' },
        draft.stage === 'intake'
          ? h('span', { className: 'ps-lead', style: { margin: 0 } }, '先写原始描述，再开始整理')
          : h(
              'div',
              { className: 'ps-btn-row' },
              h(
                'button',
                { type: 'button', className: 'ps-ghost', onClick: () => patch({ stage: 'intake' }) },
                '← 改原文'
              ),
              draft.stage === 'classify' && template
                ? h(
                    'button',
                    { type: 'button', className: 'ps-primary', onClick: () => beginFill(draft.templateId), disabled: !!busy },
                    busy === 'filling' ? '正在预填…' : '用这个框架 →'
                  )
                : null
            ),
        draft.stage === 'fill' && template
          ? h(
              'button',
              { type: 'button', className: 'ps-primary', onClick: assemble, disabled: !!busy },
              busy === 'assembling' ? '正在整理…' : '整理成需求 →'
            )
          : null
      );

      return h(
        'div',
        { className: 'ps-root' },
        h('style', null, CSS),
        h('div', { className: 'ps-dragband', 'data-window-drag': 'true', 'aria-hidden': 'true' }),
        header,
        h(
          'div',
          { className: 'ps-scroll', ref: scrollRef },
          h('div', { className: 'ps-shell' }, renderSteps(), renderBody())
        ),
        draft.stage === 'intake' ? null : nav
      );
    }

    /* ------------------------------------------------------------------ *
     * Plugin registration
     * ------------------------------------------------------------------ */

    function apply(ctx) {
      ctx.slots.inject('main', () =>
        ctx.slots.inject('sidebar.panellist', () => {
          const disposers = [];
          disposers.push(ctx.slots.register({ name: 'main', key: PANEL_ID }, PromptStudioPage));
          try {
            disposers.push(
              ctx.slots.register(
                { name: 'sidebar.panellist', id: PANEL_ID, order: 20, label: '表达整理' },
                SidebarIcon
              )
            );
          } catch (error) {
            disposers.forEach((dispose) => dispose());
            throw error;
          }
          return () => {
            disposers.forEach((dispose) => dispose());
          };
        })
      );
    }

    const api = { inject: ['slots'], apply };
    if (globalThis.__PROMPT_STUDIO_DEV__) {
      api.__dev = { TEMPLATES, findTemplate, catalogue, emptyValues, missingRequired, PromptStudioPage, SidebarIcon };
    }
    return api;
  },
});
