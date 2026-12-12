/**
 * Checks for the Host half: the JSON reader, the body reader, and the fact that
 * all three routes register.
 *
 * The model call itself needs a live provider, so it is not exercised here. What
 * this file pins down is the parsing that sits between the model and the panel —
 * a model that wraps JSON in prose, or truncates it, must produce a clear error
 * rather than a half-filled form.
 */

import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');

// `readJson` and `readBody` are module-private. Strip the `export` keywords so
// the module runs as a plain script in the sandbox, then expose what we test
// through a bound name — nothing is exported for tests alone.
const exposed = source
  .replace(/^export function apply/m, 'function apply')
  .replace(/^export (const|let|var)/gm, '$1')
  + '\n__expose({ readJson, readBody, send, apply });';

const sandbox = { console, __expose(value) { sandbox.__test = value; } };
vm.createContext(sandbox);
vm.runInContext(exposed, sandbox, { filename: 'index.js' });

if (typeof sandbox.__test?.readJson !== 'function') {
  console.error('FAIL: readJson was not exposed');
  process.exit(1);
}

const { readJson } = sandbox.__test;

let failures = 0;
function check(name, condition, detail) {
  if (condition) return;
  failures += 1;
  console.error('FAIL: ' + name + (detail ? ' — ' + detail : ''));
}

function expectJson(name, input, expected) {
  let actual;
  try {
    actual = readJson(input);
  } catch (error) {
    check(name, false, 'threw: ' + error.message);
    return;
  }
  const match = JSON.stringify(actual) === JSON.stringify(expected);
  check(name, match, 'got ' + JSON.stringify(actual));
}

function expectThrow(name, input) {
  try {
    readJson(input);
  } catch (error) {
    // The error comes from the sandbox realm, so `instanceof Error` is false
    // here; assert on the shape the caller actually relies on.
    check(name, typeof error?.message === 'string' && error.message.length > 0, 'threw without a message');
    return;
  }
  check(name, false, 'did not throw');
}

/* --- plain and wrapped JSON ---------------------------------------------- */

expectJson('plain object', '{"template":"email"}', { template: 'email' });
expectJson('object with prose around it', '好的，我判断如下：\n{"template":"email"}\n以上。', { template: 'email' });
expectJson('object inside a json fence', '```json\n{"template":"review"}\n```', { template: 'review' });
expectJson('object inside a bare fence', '```\n{"template":"review"}\n```', { template: 'review' });
expectJson('nested objects', '{"slots":[{"key":"a"}],"meta":{"n":1}}', { slots: [{ key: 'a' }], meta: { n: 1 } });

/* --- braces and quotes inside strings must not confuse the scanner -------- */

expectJson('brace inside a string value', '{"v":"a { b } c"}', { v: 'a { b } c' });
expectJson('escaped quote inside a value', '{"v":"he said \\"hi\\""}', { v: 'he said "hi"' });
expectJson('newline escape inside a value', '{"v":"a\\nb"}', { v: 'a\nb' });
expectJson('closing brace inside a string', '{"v":"}"}', { v: '}' });

/* --- failures are real errors -------------------------------------------- */

expectThrow('no object at all', '我不确定这是什么。');
expectThrow('truncated object', '{"template":"email","reason":"没写完');
expectThrow('empty reply', '');

/* --- route registration --------------------------------------------------- */

const registered = [];
const fakeCtx = {
  get() { return undefined; },
  inject(services, callback) {
    check('injects webServer', services.includes('webServer'));
    check('injects llm', services.includes('llm'));
    callback({
      get(name) {
        if (name === 'webServer') {
          return {
            register(route) {
              registered.push(route);
              return () => {};
            },
          };
        }
        if (name === 'llm') return { stream() { throw new Error('not used in this test'); } };
        return undefined;
      },
      effect(callback, label) {
        const dispose = callback();
        check('effect label is set', typeof label === 'string' && label.length > 0);
        check('effect returns a disposer', typeof dispose === 'function');
        dispose();
        return () => {};
      },
    });
  },
};

sandbox.apply(fakeCtx);

check('registers three routes', registered.length === 3, 'got ' + registered.length);
const paths = registered.map((route) => route.path).sort();
check(
  'routes are the three endpoints',
  JSON.stringify(paths) === JSON.stringify(['/prompt-studio/api/ask', '/prompt-studio/api/assemble', '/prompt-studio/api/classify']),
  JSON.stringify(paths)
);
check('every route is exact', registered.every((route) => route.kind === 'exact'));
check('every route has a handler', registered.every((route) => typeof route.handler === 'function'));

if (failures) {
  console.error('\n' + failures + ' CHECK(S) FAILED');
  process.exit(1);
}
console.log('ALL HOST CHECKS PASSED  (' + registered.length + ' routes)');
