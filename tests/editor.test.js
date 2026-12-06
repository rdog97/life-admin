import {
  applyFormatAction,
  getChecklistStats,
  handleListEnter,
  renderNotesHtml,
  toggleChecklistItem,
} from '../js/editor.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message || 'Mismatch'}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
}

function test(name, fn) {
  try {
    fn();
    passed++;
    print(`PASS: ${name}`);
  } catch (err) {
    failed++;
    print(`FAIL: ${name} -> ${err.message}`);
  }
}

test('handleListEnter continues numbered lists and exits on empty item', () => {
  const s1 = '1. Buy milk';
  const r1 = handleListEnter(s1, s1.length, s1.length);
  assertEqual(r1.value, '1. Buy milk\n2. ');
  assertEqual(r1.caret, r1.value.length);

  const r2 = handleListEnter(r1.value, r1.caret, r1.caret);
  assertEqual(r2.value, '1. Buy milk\n');
});

test('handleListEnter continues bullet and checklist items and exits on empty', () => {
  const b1 = '- Eggs';
  const br = handleListEnter(b1, b1.length, b1.length);
  assertEqual(br.value, '- Eggs\n- ');
  const brExit = handleListEnter(br.value, br.caret, br.caret);
  assertEqual(brExit.value, '- Eggs\n');

  const c1 = '- [ ] Book flight';
  const cr = handleListEnter(c1, c1.length, c1.length);
  assertEqual(cr.value, '- [ ] Book flight\n- [ ] ');
  const crExit = handleListEnter(cr.value, cr.caret, cr.caret);
  assertEqual(crExit.value, '- [ ] Book flight\n');
});

test('applyFormatAction toggles numbered lists, bullets, checklists, and bold', () => {
  const text = 'Alpha\nBeta';
  const numbered = applyFormatAction(text, 0, text.length, 'ol');
  assertEqual(numbered.value, '1. Alpha\n2. Beta');

  const unnumbered = applyFormatAction(numbered.value, 0, numbered.value.length, 'ol');
  assertEqual(unnumbered.value, 'Alpha\nBeta');

  const checked = applyFormatAction(text, 0, text.length, 'check');
  assertEqual(checked.value, '- [ ] Alpha\n- [ ] Beta');

  const bolded = applyFormatAction('Hello world', 6, 11, 'bold');
  assertEqual(bolded.value, 'Hello **world**');
});

test('toggleChecklistItem and getChecklistStats update checklist progress', () => {
  const notes = '- [ ] First\n- [x] Second\n- [ ] Third';
  assertEqual(getChecklistStats(notes).total, 3);
  assertEqual(getChecklistStats(notes).done, 1);

  const toggled = toggleChecklistItem(notes, 0);
  assertEqual(toggled, '- [x] First\n- [x] Second\n- [ ] Third');
  assertEqual(getChecklistStats(toggled).done, 2);
});

test('renderNotesHtml renders lists safely and escapes raw HTML', () => {
  const html = renderNotesHtml('1. **Bold** <script>alert(1)</script>\n2. Second\n- [x] Done item', {
    interactive: true,
    taskId: 't1',
  });
  assert(html.includes('<ol class="md-ol">'), 'should include ordered list');
  assert(html.includes('<strong>Bold</strong>'), 'should render bold');
  assert(!html.includes('<script>'), 'should escape script tags');
  assert(html.includes('data-check-task="t1"'), 'should include interactive task checkbox');
});

print(`\nResults: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed`);
}
