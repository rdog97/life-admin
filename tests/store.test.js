import {
  addColumn,
  addTask,
  advanceTaskColumn,
  clearAllTasks,
  clearSampleTasks,
  createDefaultState,
  deleteColumn,
  deleteTask,
  exportStateJson,
  extractImportedMedia,
  formatDueBadge,
  getColumnTasks,
  getPriorityBucket,
  getSortedColumns,
  importStateJson,
  isDoneColumn,
  moveTask,
  nudgeTaskRank,
  renameColumn,
  reorderColumn,
  updateTask,
} from '../js/store.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message || 'Expected equality'}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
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

test('default state creates 4 columns and sample tasks', () => {
  const s = createDefaultState();
  assertEqual(getSortedColumns(s).map((c) => c.title).join(','), 'Backlog,To Do,In Progress,Done');
  assert(s.tasks.length === 5, 'should have 5 sample tasks');
  assert(s.hasSamples === true, 'hasSamples should be true');
});

test('tasks sort by priority first, then manual rank', () => {
  let s = clearAllTasks(createDefaultState());
  const col = 'col_todo';
  ({ state: s } = addTask(s, { title: 'Low 1', columnId: col, priority: 'low' }));
  ({ state: s } = addTask(s, { title: 'Medium 1', columnId: col, priority: 'medium' }));
  ({ state: s } = addTask(s, { title: 'Urgent 1', columnId: col, priority: 'urgent' }));
  ({ state: s } = addTask(s, { title: 'High 1', columnId: col, priority: 'high' }));
  ({ state: s } = addTask(s, { title: 'Urgent 2', columnId: col, priority: 'urgent' }));

  const ordered = getColumnTasks(s, col).map((t) => t.title);
  assertEqual(
    ordered.join(' | '),
    'Urgent 1 | Urgent 2 | High 1 | Medium 1 | Low 1',
    'priority ordering'
  );
});

test('nudgeTaskRank reorders tasks within the same priority bucket', () => {
  let s = clearAllTasks(createDefaultState());
  const col = 'col_todo';
  let t1, t2, t3;
  ({ state: s, task: t1 } = addTask(s, { title: 'A', columnId: col, priority: 'high' }));
  ({ state: s, task: t2 } = addTask(s, { title: 'B', columnId: col, priority: 'high' }));
  ({ state: s, task: t3 } = addTask(s, { title: 'C', columnId: col, priority: 'high' }));

  s = nudgeTaskRank(s, t3.id, -1);
  assertEqual(getPriorityBucket(s, col, 'high').map((t) => t.title).join(','), 'A,C,B');

  s = nudgeTaskRank(s, t3.id, -1);
  assertEqual(getPriorityBucket(s, col, 'high').map((t) => t.title).join(','), 'C,A,B');

  s = nudgeTaskRank(s, t1.id, 1);
  assertEqual(getPriorityBucket(s, col, 'high').map((t) => t.title).join(','), 'C,B,A');
});

test('moveTask changes column, priority, and exact rank cleanly', () => {
  let s = clearAllTasks(createDefaultState());
  let a, b, c;
  ({ state: s, task: a } = addTask(s, { title: 'A', columnId: 'col_todo', priority: 'urgent' }));
  ({ state: s, task: b } = addTask(s, { title: 'B', columnId: 'col_todo', priority: 'urgent' }));
  ({ state: s, task: c } = addTask(s, { title: 'C', columnId: 'col_backlog', priority: 'low' }));

  s = moveTask(s, c.id, 'col_todo', 'urgent', 1);
  const bucket = getPriorityBucket(s, 'col_todo', 'urgent');
  assertEqual(bucket.map((t) => t.title).join(','), 'A,C,B');
  assertEqual(bucket.map((t) => t.rank).join(','), '0,1,2');
});

test('advanceTaskColumn moves task to next column keeping priority', () => {
  let s = clearAllTasks(createDefaultState());
  let t;
  ({ state: s, task: t } = addTask(s, { title: 'Ship v1', columnId: 'col_todo', priority: 'high' }));

  s = advanceTaskColumn(s, t.id);
  const moved = s.tasks.find((x) => x.id === t.id);
  assertEqual(moved.columnId, 'col_in_progress');
  assertEqual(moved.priority, 'high');
});

test('custom columns add, rename, reorder, and delete with task migration', () => {
  let s = clearAllTasks(createDefaultState());
  let col;
  ({ state: s, column: col } = addColumn(s, 'Blocked'));
  assertEqual(getSortedColumns(s).length, 5);

  s = renameColumn(s, col.id, 'Waiting');
  assertEqual(s.columns.find((c) => c.id === col.id).title, 'Waiting');

  s = reorderColumn(s, col.id, -1);
  assertEqual(getSortedColumns(s)[3].id, col.id);

  ({ state: s } = addTask(s, { title: 'Stuck item', columnId: col.id, priority: 'urgent' }));
  s = deleteColumn(s, col.id);
  assertEqual(getSortedColumns(s).length, 4);
  const migrated = s.tasks.find((t) => t.title === 'Stuck item');
  assertEqual(migrated.columnId, 'col_backlog');
});

test('updateTask, deleteTask, and clearSampleTasks work as expected', () => {
  let s = createDefaultState();
  const sample = s.tasks[0];
  s = updateTask(s, sample.id, { title: 'Edited title', priority: 'low' });
  const edited = s.tasks.find((t) => t.id === sample.id);
  assertEqual(edited.title, 'Edited title');
  assertEqual(edited.priority, 'low');

  s = clearSampleTasks(s);
  assertEqual(s.tasks.length, 1, 'edited task should remain after clearing samples');

  s = deleteTask(s, sample.id);
  assertEqual(s.tasks.length, 0);
});

test('export and import JSON round-trip cleanly including dueDate and images', () => {
  let s = clearAllTasks(createDefaultState());
  ({ state: s } = addTask(s, {
    title: 'Backup me',
    description: 'Notes',
    columnId: 'col_todo',
    priority: 'urgent',
    dueDate: '2026-12-15',
    images: [{ id: 'img_1', name: 'receipt.jpg', createdAt: 12345 }],
  }));
  const json = exportStateJson(s, { img_1: 'data:image/jpeg;base64,abc' });
  const restored = importStateJson(json);
  const media = extractImportedMedia(json);
  assertEqual(restored.columns.length, 4);
  assertEqual(restored.tasks.length, 1);
  assertEqual(restored.tasks[0].key, 'RL-6');
  assertEqual(restored.tasks[0].title, 'Backup me');
  assertEqual(restored.tasks[0].priority, 'urgent');
  assertEqual(restored.tasks[0].dueDate, '2026-12-15');
  assertEqual(restored.tasks[0].images.length, 1);
  assertEqual(restored.tasks[0].images[0].id, 'img_1');
  assertEqual(media.img_1, 'data:image/jpeg;base64,abc');
});

test('formatDueBadge classifies overdue, today, tomorrow, future, and done dates', () => {
  const today = '2026-12-06';
  assertEqual(formatDueBadge('2026-12-04', { todayStr: today }).tone, 'overdue');
  assertEqual(formatDueBadge('2026-12-06', { todayStr: today }).tone, 'today');
  assertEqual(formatDueBadge('2026-12-07', { todayStr: today }).tone, 'soon');
  assertEqual(formatDueBadge('2026-12-20', { todayStr: today }).tone, 'future');
  assertEqual(formatDueBadge('2026-12-04', { todayStr: today, isDone: true }).tone, 'done');
  assertEqual(formatDueBadge('', { todayStr: today }), null);
});

test('isDoneColumn matches default Done id or custom Done title', () => {
  assert(isDoneColumn({ id: 'col_done', title: 'Completed' }) === true, 'matches col_done');
  assert(isDoneColumn({ id: 'col_custom', title: '  done ' }) === true, 'matches Done title');
  assert(isDoneColumn({ id: 'col_todo', title: 'To Do' }) === false, 'does not match To Do');
});

print(`\nResults: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  throw new Error(`${failed} test(s) failed`);
}
