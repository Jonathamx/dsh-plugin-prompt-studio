/**
 * Checks for the fixed frameworks and the draft rules that guard them.
 *
 * These are the parts that decide whether the workbench is usable: a framework
 * with no required slot asks nothing and produces nothing, and one with too many
 * required slots turns a familiar task into an interrogation. Both are cheap to
 * assert and expensive to notice by hand.
 *
 * The model routes are Host-side and exercised separately; this file never
 * touches the network.
 */

import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');

globalThis.__PROMPT_STUDIO_DEV__ = true;
let spec;
globalThis.window = {
  __ModuleLoader__: { load(value) { spec = value; } },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
};

const React = {
  createElement() { return null; },
  Fragment: {},
  useState() { return [undefined, () => {}]; },
  useEffect() {},
  useMemo() {},
  useRef() { return { current: null }; },
  useCallback() { return () => {}; },
};

vm.runInThisContext(code, { filename: 'client.js' });
const mod = spec.factory((id) => {
  if (id === 'react') return React;
  throw new Error('unexpected require: ' + id);
});

const { TEMPLATES, findTemplate, catalogue, emptyValues, missingRequired } = mod.__dev;

let failures = 0;
function check(name, condition, detail) {
  if (condition) return;
  failures += 1;
  console.error('FAIL: ' + name + (detail ? ' — ' + detail : ''));
}

/* --- every framework must be answerable and worth asking ----------------- */

const seenIds = new Set();
for (const template of TEMPLATES) {
  check('template id is unique: ' + template.id, !seenIds.has(template.id));
  seenIds.add(template.id);

  check('template has a label: ' + template.id, !!String(template.label || '').trim());
  check('template has a when: ' + template.id, !!String(template.when || '').trim());
  check('template has slots: ' + template.id, template.slots.length >= 2, 'got ' + template.slots.length);

  const required = template.slots.filter((slot) => slot.required);
  check(
    'required count is 2-3: ' + template.id,
    required.length >= 2 && required.length <= 3,
    'got ' + required.length
  );

  const keys = new Set();
  for (const slot of template.slots) {
    check('slot key is unique in ' + template.id + ': ' + slot.key, !keys.has(slot.key));
    keys.add(slot.key);
    check('slot has a label: ' + template.id + '/' + slot.key, !!String(slot.label || '').trim());
    check('slot has a hint: ' + template.id + '/' + slot.key, !!String(slot.hint || '').trim());
  }
}

/* --- the catalogue the classifier sees ---------------------------------- */

const rows = catalogue();
check('catalogue covers every template', rows.length === TEMPLATES.length);
check(
  'catalogue carries no slot detail',
  rows.every((row) => Object.keys(row).sort().join(',') === 'id,label,when')
);
check('generic is always an option', rows.some((row) => row.id === 'generic'));

/* --- emptyValues / missingRequired agree with each other ------------------ */

for (const template of TEMPLATES) {
  const values = emptyValues(template);
  check(
    'emptyValues keys match slots: ' + template.id,
    Object.keys(values).sort().join(',') === template.slots.map((slot) => slot.key).sort().join(',')
  );
  check(
    'every slot starts missing: ' + template.id,
    missingRequired(template, values).length === template.slots.filter((slot) => slot.required).length
  );

  // Filling exactly the required slots must clear the gate, so the user is never
  // blocked by a slot the framework itself does not demand.
  const answered = Object.assign({}, values);
  for (const slot of template.slots) {
    if (slot.required) answered[slot.key] = '已填写内容';
  }
  check('filling required slots clears the gate: ' + template.id, missingRequired(template, answered).length === 0);

  // Whitespace is not an answer.
  const blank = Object.assign({}, answered);
  for (const slot of template.slots) {
    if (slot.required) blank[slot.key] = '   ';
  }
  check('whitespace does not count as filled: ' + template.id, missingRequired(template, blank).length > 0);
}

/* --- lookups ------------------------------------------------------------- */

check('findTemplate returns a known template', findTemplate('weekly-report')?.id === 'weekly-report');
check('findTemplate returns null for unknown ids', findTemplate('does-not-exist') === null);
check('findTemplate tolerates an empty id', findTemplate('') === null);

if (failures) {
  console.error('\n' + failures + ' CHECK(S) FAILED');
  process.exit(1);
}
console.log('ALL FRAMEWORK CHECKS PASSED  (' + TEMPLATES.length + ' frameworks)');
for (const template of TEMPLATES) {
  const required = template.slots.filter((slot) => slot.required).length;
  console.log('  ' + template.id.padEnd(14) + template.slots.length + ' slots, ' + required + ' required');
}
