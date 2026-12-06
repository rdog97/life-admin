export const STORAGE_KEY = 'life-jira-state-v1';

export const PRIORITIES = ['urgent', 'high', 'medium', 'low'];

export const PRIORITY_META = {
  urgent: { label: 'Urgent', short: 'P0', weight: 0 },
  high: { label: 'High', short: 'P1', weight: 1 },
  medium: { label: 'Medium', short: 'P2', weight: 2 },
  low: { label: 'Low', short: 'P3', weight: 3 },
};

export function createId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeDueDate(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

export function normalizeImages(images) {
  if (!Array.isArray(images)) return [];
  const seen = new Set();
  const out = [];
  for (const item of images) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'Photo',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    });
  }
  return out;
}

export function getLocalDateString(offsetDays = 0, baseDate = new Date()) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isDoneColumn(column) {
  if (!column) return false;
  return column.id === 'col_done' || column.title.trim().toLowerCase() === 'done';
}

export function formatDueBadge(dueDate, { isDone = false, todayStr = getLocalDateString(0) } = {}) {
  const clean = normalizeDueDate(dueDate);
  if (!clean) return null;

  const parseUtc = (str) => {
    const [y, m, d] = str.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [, monthNum, dayNum] = clean.split('-').map(Number);
  const shortDate = `${months[monthNum - 1]} ${dayNum}`;

  if (isDone) {
    return { label: shortDate, tone: 'done' };
  }

  const diffDays = Math.round((parseUtc(clean) - parseUtc(todayStr)) / 86400000);
  if (diffDays < 0) {
    return { label: `Overdue · ${shortDate}`, tone: 'overdue' };
  }
  if (diffDays === 0) {
    return { label: 'Due Today', tone: 'today' };
  }
  if (diffDays === 1) {
    return { label: 'Tomorrow', tone: 'soon' };
  }
  return { label: shortDate, tone: 'future' };
}

export function createDefaultColumns() {
  return [
    { id: 'col_backlog', title: 'Backlog', order: 0 },
    { id: 'col_todo', title: 'To Do', order: 1 },
    { id: 'col_in_progress', title: 'In Progress', order: 2 },
    { id: 'col_done', title: 'Done', order: 3 },
  ];
}

export function createDefaultState() {
  const now = Date.now();
  const columns = createDefaultColumns();
  const tasks = [
    {
      id: 'task_sample_1',
      key: 'RL-1',
      title: 'Pay rent & review monthly budget',
      description: 'Check direct debits and update savings transfer.',
      columnId: 'col_in_progress',
      priority: 'urgent',
      dueDate: getLocalDateString(0),
      rank: 0,
      createdAt: now - 50000,
      updatedAt: now - 50000,
      isSample: true,
    },
    {
      id: 'task_sample_2',
      key: 'RL-2',
      title: 'Book dentist appointment',
      description: 'Ask for an early morning slot next week.',
      columnId: 'col_todo',
      priority: 'high',
      dueDate: getLocalDateString(1),
      rank: 0,
      createdAt: now - 40000,
      updatedAt: now - 40000,
      isSample: true,
    },
    {
      id: 'task_sample_3',
      key: 'RL-3',
      title: 'Grocery run for the week',
      description: 'Eggs, chicken, greens, oats, coffee beans.',
      columnId: 'col_todo',
      priority: 'medium',
      dueDate: '',
      rank: 0,
      createdAt: now - 30000,
      updatedAt: now - 30000,
      isSample: true,
    },
    {
      id: 'task_sample_4',
      key: 'RL-4',
      title: 'Plan weekend trip with friends',
      description: 'Compare train times and Airbnbs.',
      columnId: 'col_backlog',
      priority: 'low',
      dueDate: getLocalDateString(7),
      rank: 0,
      createdAt: now - 20000,
      updatedAt: now - 20000,
      isSample: true,
    },
    {
      id: 'task_sample_5',
      key: 'RL-5',
      title: "Add Ryan's Life to iPhone Home Screen",
      description: 'Tap Share in Safari -> Add to Home Screen.',
      columnId: 'col_done',
      priority: 'medium',
      dueDate: '',
      rank: 0,
      createdAt: now - 10000,
      updatedAt: now - 10000,
      isSample: true,
    },
  ];

  return {
    version: 1,
    nextKeyNumber: 6,
    hasSamples: true,
    columns,
    tasks: normalizeRanks(tasks),
  };
}

export function normalizeColumns(columns) {
  return [...columns]
    .sort((a, b) => a.order - b.order)
    .map((col, idx) => ({ ...col, order: idx }));
}

export function normalizeRanks(tasks) {
  const buckets = new Map();
  for (const task of tasks) {
    const priority = PRIORITIES.includes(task.priority) ? task.priority : 'medium';
    const bucketKey = `${task.columnId}::${priority}`;
    if (!buckets.has(bucketKey)) buckets.set(bucketKey, []);
    buckets.get(bucketKey).push({ ...task, priority });
  }

  const normalized = [];
  for (const list of buckets.values()) {
    list.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
    list.forEach((t, idx) => {
      normalized.push({ ...t, rank: idx });
    });
  }
  return normalized;
}

export function compareTasks(a, b) {
  const wa = PRIORITY_META[a.priority]?.weight ?? 2;
  const wb = PRIORITY_META[b.priority]?.weight ?? 2;
  if (wa !== wb) return wa - wb;
  if (a.rank !== b.rank) return a.rank - b.rank;
  return (a.createdAt || 0) - (b.createdAt || 0);
}

export function getSortedColumns(state) {
  return [...state.columns].sort((a, b) => a.order - b.order);
}

export function getColumnTasks(state, columnId, filters = {}) {
  const query = (filters.query || '').trim().toLowerCase();
  const priorityFilter = filters.priorityFilter || 'all';

  return state.tasks
    .filter((t) => t.columnId === columnId)
    .filter((t) => {
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (!query) return true;
      return (
        t.title.toLowerCase().includes(query) ||
        (t.description || '').toLowerCase().includes(query) ||
        (t.key || '').toLowerCase().includes(query)
      );
    })
    .sort(compareTasks);
}

export function getPriorityBucket(state, columnId, priority) {
  return state.tasks
    .filter((t) => t.columnId === columnId && t.priority === priority)
    .sort(compareTasks);
}

export function addTask(
  state,
  { title, description = '', columnId, priority = 'medium', dueDate = '', images = [] }
) {
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Task title is required');

  const sortedCols = getSortedColumns(state);
  const validColId = sortedCols.some((c) => c.id === columnId)
    ? columnId
    : sortedCols[0].id;
  const validPriority = PRIORITIES.includes(priority) ? priority : 'medium';

  const bucket = getPriorityBucket(state, validColId, validPriority);
  const now = Date.now();
  const keyNum = state.nextKeyNumber || 1;
  const task = {
    id: createId('task'),
    key: `RL-${keyNum}`,
    title: cleanTitle,
    description: description.trim(),
    columnId: validColId,
    priority: validPriority,
    dueDate: normalizeDueDate(dueDate),
    images: normalizeImages(images),
    rank: bucket.length,
    createdAt: now,
    updatedAt: now,
  };

  return {
    state: {
      ...state,
      nextKeyNumber: keyNum + 1,
      tasks: normalizeRanks([...state.tasks, task]),
    },
    task,
  };
}

export function updateTask(state, taskId, updates) {
  const existing = state.tasks.find((t) => t.id === taskId);
  if (!existing) return state;

  const nextTitle = updates.title !== undefined ? updates.title.trim() : existing.title;
  if (!nextTitle) throw new Error('Task title is required');

  const nextColumnId =
    updates.columnId !== undefined && state.columns.some((c) => c.id === updates.columnId)
      ? updates.columnId
      : existing.columnId;
  const nextPriority =
    updates.priority !== undefined && PRIORITIES.includes(updates.priority)
      ? updates.priority
      : existing.priority;

  const bucketChanged = nextColumnId !== existing.columnId || nextPriority !== existing.priority;
  const targetBucketSize = bucketChanged
    ? getPriorityBucket(state, nextColumnId, nextPriority).length
    : existing.rank;

  const updatedTasks = state.tasks.map((t) =>
    t.id === taskId
      ? {
          ...t,
          title: nextTitle,
          description:
            updates.description !== undefined ? updates.description.trim() : t.description,
          dueDate:
            updates.dueDate !== undefined ? normalizeDueDate(updates.dueDate) : normalizeDueDate(t.dueDate),
          images:
            updates.images !== undefined ? normalizeImages(updates.images) : normalizeImages(t.images),
          columnId: nextColumnId,
          priority: nextPriority,
          rank: targetBucketSize,
          updatedAt: Date.now(),
          isSample: false,
        }
      : t
  );

  return {
    ...state,
    tasks: normalizeRanks(updatedTasks),
  };
}

export function deleteTask(state, taskId) {
  const tasks = normalizeRanks(state.tasks.filter((t) => t.id !== taskId));
  return {
    ...state,
    hasSamples: tasks.some((t) => t.isSample),
    tasks,
  };
}

export function moveTask(state, taskId, targetColumnId, targetPriority, targetIndexInBucket = Infinity) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return state;
  if (!state.columns.some((c) => c.id === targetColumnId)) return state;

  const validPriority = PRIORITIES.includes(targetPriority) ? targetPriority : task.priority;

  const otherTasks = state.tasks.filter((t) => t.id !== taskId);
  const targetBucket = otherTasks
    .filter((t) => t.columnId === targetColumnId && t.priority === validPriority)
    .sort(compareTasks);

  const clampedIndex = Math.max(0, Math.min(targetIndexInBucket, targetBucket.length));
  const movedTask = {
    ...task,
    columnId: targetColumnId,
    priority: validPriority,
    updatedAt: Date.now(),
  };

  targetBucket.splice(clampedIndex, 0, movedTask);
  const reindexedTargetBucket = targetBucket.map((t, idx) => ({ ...t, rank: idx }));

  const unrelatedTasks = otherTasks.filter(
    (t) => !(t.columnId === targetColumnId && t.priority === validPriority)
  );

  return {
    ...state,
    tasks: normalizeRanks([...unrelatedTasks, ...reindexedTargetBucket]),
  };
}

export function nudgeTaskRank(state, taskId, delta) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return state;

  const bucket = getPriorityBucket(state, task.columnId, task.priority);
  const currentIdx = bucket.findIndex((t) => t.id === taskId);
  if (currentIdx === -1) return state;

  const nextIdx = Math.max(0, Math.min(bucket.length - 1, currentIdx + delta));
  if (nextIdx === currentIdx) return state;

  return moveTask(state, taskId, task.columnId, task.priority, nextIdx);
}

export function advanceTaskColumn(state, taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return state;

  const sortedCols = getSortedColumns(state);
  const colIdx = sortedCols.findIndex((c) => c.id === task.columnId);
  if (colIdx === -1 || colIdx >= sortedCols.length - 1) return state;

  const nextCol = sortedCols[colIdx + 1];
  return moveTask(state, taskId, nextCol.id, task.priority, Infinity);
}

export function addColumn(state, title) {
  const clean = title.trim();
  if (!clean) throw new Error('Column name is required');

  const sortedCols = getSortedColumns(state);
  const newCol = {
    id: createId('col'),
    title: clean,
    order: sortedCols.length,
  };

  return {
    state: {
      ...state,
      columns: normalizeColumns([...sortedCols, newCol]),
    },
    column: newCol,
  };
}

export function renameColumn(state, columnId, newTitle) {
  const clean = newTitle.trim();
  if (!clean) throw new Error('Column name is required');

  return {
    ...state,
    columns: state.columns.map((c) => (c.id === columnId ? { ...c, title: clean } : c)),
  };
}

export function reorderColumn(state, columnId, delta) {
  const sortedCols = getSortedColumns(state);
  const idx = sortedCols.findIndex((c) => c.id === columnId);
  if (idx === -1) return state;

  const targetIdx = Math.max(0, Math.min(sortedCols.length - 1, idx + delta));
  if (targetIdx === idx) return state;

  const [moved] = sortedCols.splice(idx, 1);
  sortedCols.splice(targetIdx, 0, moved);

  return {
    ...state,
    columns: sortedCols.map((c, i) => ({ ...c, order: i })),
  };
}

export function deleteColumn(state, columnId, fallbackColumnId) {
  const sortedCols = getSortedColumns(state);
  if (sortedCols.length <= 1) {
    throw new Error('Cannot delete the last column');
  }

  const remaining = sortedCols.filter((c) => c.id !== columnId);
  if (remaining.length === sortedCols.length) return state;

  const targetColId =
    fallbackColumnId && remaining.some((c) => c.id === fallbackColumnId)
      ? fallbackColumnId
      : remaining[0].id;

  const migratedTasks = state.tasks.map((t) =>
    t.columnId === columnId
      ? { ...t, columnId: targetColId, rank: Number.MAX_SAFE_INTEGER, updatedAt: Date.now() }
      : t
  );

  return {
    ...state,
    columns: normalizeColumns(remaining),
    tasks: normalizeRanks(migratedTasks),
  };
}

export function clearSampleTasks(state) {
  const remaining = normalizeRanks(state.tasks.filter((t) => !t.isSample));
  return {
    ...state,
    hasSamples: false,
    tasks: remaining,
  };
}

export function clearAllTasks(state) {
  return {
    ...state,
    hasSamples: false,
    tasks: [],
  };
}

export function exportStateJson(state, mediaMap = null) {
  const payload = {
    app: 'ryans-life',
    exportedAt: new Date().toISOString(),
    state,
  };
  if (mediaMap && Object.keys(mediaMap).length > 0) {
    payload.media = mediaMap;
  }
  return JSON.stringify(payload, null, 2);
}

export function extractImportedMedia(rawText) {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed && parsed.media && typeof parsed.media === 'object') {
      return parsed.media;
    }
  } catch {
    // Ignore
  }
  return {};
}

export function importStateJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file');
  }

  const candidate = parsed?.state || parsed;
  if (!candidate || !Array.isArray(candidate.columns) || !Array.isArray(candidate.tasks)) {
    throw new Error('Backup file is missing columns or tasks');
  }
  if (candidate.columns.length === 0) {
    throw new Error('Backup must contain at least one column');
  }

  const columns = normalizeColumns(
    candidate.columns.map((c, i) => ({
      id: String(c.id || createId('col')),
      title: String(c.title || `Column ${i + 1}`).trim() || `Column ${i + 1}`,
      order: typeof c.order === 'number' ? c.order : i,
    }))
  );
  const validColIds = new Set(columns.map((c) => c.id));
  const fallbackColId = columns[0].id;

  let maxNum = Number(candidate.nextKeyNumber) || 1;
  const tasks = candidate.tasks
    .filter((t) => t && typeof t.title === 'string' && t.title.trim())
    .map((t, idx) => {
      const key = typeof t.key === 'string' && t.key.trim() ? t.key.trim() : `RL-${idx + 1}`;
      const match = /^(?:RL|LIFE)-(\d+)$/.exec(key);
      if (match) {
        maxNum = Math.max(maxNum, Number(match[1]) + 1);
      }
      return {
        id: String(t.id || createId('task')),
        key,
        title: t.title.trim(),
        description: typeof t.description === 'string' ? t.description.trim() : '',
        dueDate: normalizeDueDate(t.dueDate),
        images: normalizeImages(t.images),
        columnId: validColIds.has(t.columnId) ? t.columnId : fallbackColId,
        priority: PRIORITIES.includes(t.priority) ? t.priority : 'medium',
        rank: typeof t.rank === 'number' ? t.rank : idx,
        createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
        updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : Date.now(),
        isSample: Boolean(t.isSample),
      };
    });

  return {
    version: 1,
    nextKeyNumber: Math.max(maxNum, tasks.length + 1),
    hasSamples: tasks.some((t) => t.isSample),
    columns,
    tasks: normalizeRanks(tasks),
  };
}

export function loadState(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return createDefaultState();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return importStateJson(raw);
  } catch {
    return createDefaultState();
  }
}

export function saveState(state, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
