import {
  PRIORITY_META,
  addColumn,
  addTask,
  advanceTaskColumn,
  clearAllTasks,
  clearSampleTasks,
  deleteColumn,
  deleteTask,
  exportStateJson,
  formatDueBadge,
  getColumnTasks,
  getLocalDateString,
  getPriorityBucket,
  getSortedColumns,
  importStateJson,
  isDoneColumn,
  loadState,
  moveTask,
  nudgeTaskRank,
  renameColumn,
  reorderColumn,
  saveState,
  updateTask,
} from './store.js';
import { attachBoardDnD } from './dnd.js';
import { launchConfetti } from './confetti.js';

const THEME_KEY = 'life-jira-theme';

let state = loadState();
let activeColumnId = getSortedColumns(state)[0]?.id || null;
let searchQuery = '';
let priorityFilter = 'all';
let editingTaskId = null;
let modalPriority = 'medium';
let modalColumnId = activeColumnId;
let toastTimer = null;

// DOM refs
const els = {
  board: document.getElementById('board'),
  columnTabs: document.getElementById('column-tabs'),
  filterBar: document.getElementById('filter-bar'),
  btnFilterToggle: document.getElementById('btn-filter-toggle'),
  searchInput: document.getElementById('search-input'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  priorityFilters: document.getElementById('priority-filters'),
  sampleBanner: document.getElementById('sample-banner'),
  btnClearSamples: document.getElementById('btn-clear-samples'),
  btnTheme: document.getElementById('btn-theme'),
  btnSettings: document.getElementById('btn-settings'),
  btnDesktopAdd: document.getElementById('btn-desktop-add'),
  fabAdd: document.getElementById('fab-add'),

  // Task Modal
  taskModal: document.getElementById('task-modal'),
  taskModalTitle: document.getElementById('task-modal-title'),
  taskModalKey: document.getElementById('task-modal-key'),
  taskForm: document.getElementById('task-form'),
  taskId: document.getElementById('task-id'),
  taskTitleInput: document.getElementById('task-title-input'),
  taskDescInput: document.getElementById('task-desc-input'),
  taskDueInput: document.getElementById('task-due-input'),
  duePresets: document.getElementById('due-presets'),
  taskPriorityPicker: document.getElementById('task-priority-picker'),
  taskColumnPicker: document.getElementById('task-column-picker'),
  rankControls: document.getElementById('rank-controls'),
  rankPositionLabel: document.getElementById('rank-position-label'),
  btnRankUp: document.getElementById('btn-rank-up'),
  btnRankDown: document.getElementById('btn-rank-down'),
  btnDeleteTask: document.getElementById('btn-delete-task'),
  btnCancelTask: document.getElementById('btn-cancel-task'),
  btnCloseTask: document.getElementById('btn-close-task'),
  btnSaveTask: document.getElementById('btn-save-task'),

  // Settings Modal
  settingsModal: document.getElementById('settings-modal'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  columnsManager: document.getElementById('columns-manager'),
  addColumnForm: document.getElementById('add-column-form'),
  newColumnInput: document.getElementById('new-column-input'),
  btnExport: document.getElementById('btn-export'),
  inputImport: document.getElementById('input-import'),
  btnResetEmpty: document.getElementById('btn-reset-empty'),

  toast: document.getElementById('toast'),
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2400);
}

function maybeCelebrateDone(prevColumnId, nextColumnId, nextState) {
  if (!nextColumnId || prevColumnId === nextColumnId) return;
  const targetCol = nextState.columns.find((c) => c.id === nextColumnId);
  if (isDoneColumn(targetCol)) {
    launchConfetti();
  }
}

function setState(nextState, { persist = true } = {}) {
  state = nextState;
  const cols = getSortedColumns(state);
  if (!cols.some((c) => c.id === activeColumnId)) {
    activeColumnId = cols[0]?.id || null;
  }
  if (persist) saveState(state);
  render();
}

// Theme
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.setAttribute('data-theme', saved);
  }
  updateThemeIcon();
}

function getEffectiveTheme() {
  const explicit = document.documentElement.getAttribute('data-theme');
  if (explicit === 'light' || explicit === 'dark') return explicit;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function toggleTheme() {
  const next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(THEME_KEY, next);
  updateThemeIcon();
}

function updateThemeIcon() {
  const isDark = getEffectiveTheme() === 'dark';
  els.btnTheme.innerHTML = isDark
    ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>'
    : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
}

// Rendering
function render() {
  const columns = getSortedColumns(state);
  const filters = { query: searchQuery, priorityFilter };

  els.sampleBanner.classList.toggle('hidden', !state.hasSamples);

  // Render mobile column tabs
  els.columnTabs.innerHTML = columns
    .map((col) => {
      const count = getColumnTasks(state, col.id, filters).length;
      const isActive = col.id === activeColumnId;
      return `
        <button class="col-tab ${isActive ? 'active' : ''}" type="button" data-col-tab="${escapeHtml(col.id)}">
          <span>${escapeHtml(col.title)}</span>
          <span class="tab-count">${count}</span>
        </button>
      `;
    })
    .join('');

  // Render board columns
  els.board.innerHTML = columns
    .map((col, colIdx) => {
      const tasks = getColumnTasks(state, col.id, filters);
      const nextCol = columns[colIdx + 1] || null;
      const bucketSizes = {};
      for (const t of tasks) {
        bucketSizes[t.priority] = (bucketSizes[t.priority] || 0) + 1;
      }

      const cardsHtml =
        tasks.length === 0
          ? `<div class="empty-col">${
              searchQuery || priorityFilter !== 'all'
                ? 'No matching tasks'
                : 'No tasks yet'
            }</div>`
          : tasks
              .map((task) => {
                const meta = PRIORITY_META[task.priority] || PRIORITY_META.medium;
                const showRank = bucketSizes[task.priority] > 1;
                const due = formatDueBadge(task.dueDate, { isDone: isDoneColumn(col) });
                const dueHtml = due
                  ? `<span class="due-badge due-${escapeHtml(due.tone)}">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>
                      <span>${escapeHtml(due.label)}</span>
                    </span>`
                  : '';
                const advanceHtml = nextCol
                  ? `<button class="card-advance" type="button" data-advance-id="${escapeHtml(task.id)}" title="Move to ${escapeHtml(nextCol.title)}">
                      <span>${escapeHtml(nextCol.title)}</span>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                    </button>`
                  : '';

                return `
                  <article class="task-card priority-${escapeHtml(task.priority)}" data-task-id="${escapeHtml(task.id)}" data-priority="${escapeHtml(task.priority)}" tabindex="0">
                    <div class="card-top">
                      <div class="card-meta">
                        <span class="task-key">${escapeHtml(task.key)}</span>
                        <span class="priority-badge badge-${escapeHtml(task.priority)}">${escapeHtml(meta.label)}</span>
                        ${showRank ? `<span class="rank-pill">#${task.rank + 1}</span>` : ''}
                      </div>
                      <button class="drag-handle" type="button" aria-label="Drag to reorder" title="Drag to reorder">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>
                      </button>
                    </div>
                    <h3 class="card-title">${escapeHtml(task.title)}</h3>
                    ${
                      task.description
                        ? `<p class="card-desc">${escapeHtml(task.description)}</p>`
                        : ''
                    }
                    ${
                      dueHtml || advanceHtml
                        ? `<div class="card-actions">${dueHtml}${advanceHtml}</div>`
                        : ''
                    }
                  </article>
                `;
              })
              .join('');

      return `
        <section class="column" data-column-id="${escapeHtml(col.id)}">
          <div class="column-header">
            <div class="column-heading">
              <h2 class="column-title">${escapeHtml(col.title)}</h2>
              <span class="column-count">${tasks.length}</span>
            </div>
            <button class="col-add-btn" type="button" data-add-col="${escapeHtml(col.id)}" aria-label="Add task to ${escapeHtml(col.title)}" title="Add task">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
            </button>
          </div>
          <div class="column-body">${cardsHtml}</div>
        </section>
      `;
    })
    .join('');

  if (!els.settingsModal.classList.contains('hidden')) {
    renderColumnsManager();
  }
}

function scrollToColumn(columnId, smooth = true) {
  activeColumnId = columnId;
  els.columnTabs.querySelectorAll('.col-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.colTab === columnId);
  });
  const colEl = els.board.querySelector(`.column[data-column-id="${CSS.escape(columnId)}"]`);
  if (colEl) {
    colEl.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', inline: 'start', block: 'nearest' });
  }
}

// Task Modal
function renderModalPickers() {
  els.taskPriorityPicker.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.value === modalPriority);
  });

  const columns = getSortedColumns(state);
  els.taskColumnPicker.innerHTML = columns
    .map(
      (col) => `
      <button type="button" class="col-pick-btn ${col.id === modalColumnId ? 'selected' : ''}" data-col-value="${escapeHtml(col.id)}">
        ${escapeHtml(col.title)}
      </button>
    `
    )
    .join('');
}

function updateModalRankControls() {
  if (!editingTaskId) {
    els.rankControls.classList.add('hidden');
    return;
  }
  const task = state.tasks.find((t) => t.id === editingTaskId);
  if (!task) {
    els.rankControls.classList.add('hidden');
    return;
  }

  const bucket = getPriorityBucket(state, task.columnId, task.priority);
  const idx = bucket.findIndex((t) => t.id === editingTaskId);
  const sameBucket = task.columnId === modalColumnId && task.priority === modalPriority;

  els.rankControls.classList.toggle('hidden', !sameBucket || bucket.length <= 1);
  els.rankPositionLabel.textContent = `#${idx + 1} of ${bucket.length}`;
  els.btnRankUp.disabled = idx <= 0;
  els.btnRankDown.disabled = idx >= bucket.length - 1;
}

function openCreateTaskModal(defaultColId = activeColumnId) {
  editingTaskId = null;
  modalColumnId = defaultColId || getSortedColumns(state)[0]?.id;
  modalPriority = priorityFilter !== 'all' ? priorityFilter : 'medium';

  els.taskModalTitle.textContent = 'New Task';
  els.taskModalKey.classList.add('hidden');
  els.taskId.value = '';
  els.taskTitleInput.value = '';
  els.taskDescInput.value = '';
  els.taskDueInput.value = '';
  els.btnDeleteTask.classList.add('hidden');
  els.btnSaveTask.textContent = 'Create Task';

  renderModalPickers();
  updateModalRankControls();
  els.taskModal.classList.remove('hidden');
  requestAnimationFrame(() => els.taskTitleInput.focus());
}

function openEditTaskModal(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;

  editingTaskId = task.id;
  modalColumnId = task.columnId;
  modalPriority = task.priority;

  els.taskModalTitle.textContent = 'Edit Task';
  els.taskModalKey.textContent = task.key;
  els.taskModalKey.classList.remove('hidden');
  els.taskId.value = task.id;
  els.taskTitleInput.value = task.title;
  els.taskDescInput.value = task.description || '';
  els.taskDueInput.value = task.dueDate || '';
  els.btnDeleteTask.classList.remove('hidden');
  els.btnSaveTask.textContent = 'Save';

  renderModalPickers();
  updateModalRankControls();
  els.taskModal.classList.remove('hidden');
}

function closeTaskModal() {
  els.taskModal.classList.add('hidden');
  editingTaskId = null;
}

// Settings & Columns Modal
function renderColumnsManager() {
  const columns = getSortedColumns(state);
  els.columnsManager.innerHTML = columns
    .map((col, idx) => {
      const count = state.tasks.filter((t) => t.columnId === col.id).length;
      return `
        <div class="col-manage-row" data-manage-col="${escapeHtml(col.id)}">
          <input class="input col-rename-input" type="text" maxlength="32" value="${escapeHtml(col.title)}" data-rename-col="${escapeHtml(col.id)}" aria-label="Column name" />
          <span class="col-manage-count" title="${count} task(s)">${count}</span>
          <button type="button" class="icon-btn small" data-move-col="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Move column left">&uarr;</button>
          <button type="button" class="icon-btn small" data-move-col="1" ${idx === columns.length - 1 ? 'disabled' : ''} aria-label="Move column right">&darr;</button>
          <button type="button" class="icon-btn small danger-icon" data-delete-col="${escapeHtml(col.id)}" ${columns.length <= 1 ? 'disabled' : ''} aria-label="Delete column">&times;</button>
        </div>
      `;
    })
    .join('');
}

function openSettingsModal() {
  renderColumnsManager();
  els.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  els.settingsModal.classList.add('hidden');
}

// Event Wiring
els.btnFilterToggle.addEventListener('click', () => {
  const isHidden = els.filterBar.classList.toggle('hidden');
  els.btnFilterToggle.classList.toggle('active', !isHidden);
  if (!isHidden) {
    els.searchInput.focus();
  }
});

els.searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value;
  els.btnClearSearch.classList.toggle('hidden', !searchQuery);
  render();
});

els.btnClearSearch.addEventListener('click', () => {
  searchQuery = '';
  els.searchInput.value = '';
  els.btnClearSearch.classList.add('hidden');
  render();
});

els.priorityFilters.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-priority]');
  if (!btn) return;
  priorityFilter = btn.dataset.priority;
  els.priorityFilters.querySelectorAll('.chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.priority === priorityFilter);
  });
  render();
});

els.btnTheme.addEventListener('click', toggleTheme);
els.btnSettings.addEventListener('click', openSettingsModal);
els.btnDesktopAdd.addEventListener('click', () => openCreateTaskModal(activeColumnId));
els.fabAdd.addEventListener('click', () => openCreateTaskModal(activeColumnId));

els.btnClearSamples.addEventListener('click', () => {
  setState(clearSampleTasks(state));
  showToast('Sample tasks cleared');
});

els.columnTabs.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-col-tab]');
  if (!tab) return;
  scrollToColumn(tab.dataset.colTab, true);
});

// Keep active tab synced while horizontally swiping columns on mobile
let scrollSyncTimer = null;
els.board.addEventListener(
  'scroll',
  () => {
    clearTimeout(scrollSyncTimer);
    scrollSyncTimer = setTimeout(() => {
      const boardLeft = els.board.getBoundingClientRect().left;
      let closestId = activeColumnId;
      let closestDist = Infinity;
      els.board.querySelectorAll('.column').forEach((colEl) => {
        const dist = Math.abs(colEl.getBoundingClientRect().left - boardLeft);
        if (dist < closestDist) {
          closestDist = dist;
          closestId = colEl.dataset.columnId;
        }
      });
      if (closestId && closestId !== activeColumnId) {
        activeColumnId = closestId;
        els.columnTabs.querySelectorAll('.col-tab').forEach((tab) => {
          tab.classList.toggle('active', tab.dataset.colTab === activeColumnId);
        });
      }
    }, 80);
  },
  { passive: true }
);

// Board click delegation (add in column, quick advance, open task)
els.board.addEventListener('click', (e) => {
  const addBtn = e.target.closest('[data-add-col]');
  if (addBtn) {
    openCreateTaskModal(addBtn.dataset.addCol);
    return;
  }

  const advBtn = e.target.closest('[data-advance-id]');
  if (advBtn) {
    e.stopPropagation();
    const taskId = advBtn.dataset.advanceId;
    const prevTask = state.tasks.find((t) => t.id === taskId);
    const nextState = advanceTaskColumn(state, taskId);
    const updatedTask = nextState.tasks.find((t) => t.id === taskId);
    const targetCol = nextState.columns.find((c) => c.id === updatedTask?.columnId);
    setState(nextState);
    if (prevTask && targetCol) {
      maybeCelebrateDone(prevTask.columnId, targetCol.id, nextState);
      showToast(`Moved ${prevTask.key} -> ${targetCol.title}`);
    }
    return;
  }

  if (e.target.closest('.drag-handle')) return;

  const card = e.target.closest('.task-card');
  if (card) {
    openEditTaskModal(card.dataset.taskId);
  }
});

// Keyboard accessibility for opening cards
els.board.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    const card = e.target.closest('.task-card');
    if (card && e.target === card) {
      e.preventDefault();
      openEditTaskModal(card.dataset.taskId);
    }
  }
});

// Drag and drop integration
attachBoardDnD(els.board, {
  onDrop({ taskId, columnId, targetTaskId, targetPriority, position }) {
    const dragged = state.tasks.find((t) => t.id === taskId);
    if (!dragged) return;

    if (targetTaskId && targetPriority) {
      const bucketWithoutDragged = getPriorityBucket(state, columnId, targetPriority).filter(
        (t) => t.id !== taskId
      );
      const targetIdx = bucketWithoutDragged.findIndex((t) => t.id === targetTaskId);
      const insertIdx = targetIdx === -1 ? bucketWithoutDragged.length : targetIdx + (position === 'after' ? 1 : 0);

      const nextState = moveTask(state, taskId, columnId, targetPriority, insertIdx);
      setState(nextState);
      maybeCelebrateDone(dragged.columnId, columnId, nextState);

      const changedPriority = dragged.priority !== targetPriority;
      const changedColumn = dragged.columnId !== columnId;
      if (changedColumn || changedPriority) {
        const colTitle = nextState.columns.find((c) => c.id === columnId)?.title || '';
        const pLabel = PRIORITY_META[targetPriority]?.label || targetPriority;
        showToast(`${dragged.key} -> ${colTitle} (${pLabel})`);
      }
      return;
    }

    // Dropped on empty column area -> keep existing priority
    const nextState = moveTask(state, taskId, columnId, dragged.priority, Infinity);
    setState(nextState);
    maybeCelebrateDone(dragged.columnId, columnId, nextState);
    if (dragged.columnId !== columnId) {
      const colTitle = nextState.columns.find((c) => c.id === columnId)?.title || '';
      showToast(`Moved ${dragged.key} -> ${colTitle}`);
    }
  },
});

// Task modal events
els.taskPriorityPicker.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-value]');
  if (!btn) return;
  modalPriority = btn.dataset.value;
  renderModalPickers();
  updateModalRankControls();
});

els.taskColumnPicker.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-col-value]');
  if (!btn) return;
  modalColumnId = btn.dataset.colValue;
  renderModalPickers();
  updateModalRankControls();
});

els.btnRankUp.addEventListener('click', () => {
  if (!editingTaskId) return;
  setState(nudgeTaskRank(state, editingTaskId, -1));
  updateModalRankControls();
});

els.btnRankDown.addEventListener('click', () => {
  if (!editingTaskId) return;
  setState(nudgeTaskRank(state, editingTaskId, 1));
  updateModalRankControls();
});

els.duePresets.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-due-offset]');
  if (!btn) return;
  const offset = btn.dataset.dueOffset;
  els.taskDueInput.value = offset === 'clear' ? '' : getLocalDateString(Number(offset));
});

els.taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = els.taskTitleInput.value.trim();
  if (!title) return;
  const description = els.taskDescInput.value;
  const dueDate = els.taskDueInput.value;

  if (editingTaskId) {
    const prevTask = state.tasks.find((t) => t.id === editingTaskId);
    const nextState = updateTask(state, editingTaskId, {
      title,
      description,
      dueDate,
      priority: modalPriority,
      columnId: modalColumnId,
    });
    setState(nextState);
    if (prevTask) {
      maybeCelebrateDone(prevTask.columnId, modalColumnId, nextState);
    }
    showToast('Task updated');
  } else {
    const { state: nextState, task } = addTask(state, {
      title,
      description,
      dueDate,
      priority: modalPriority,
      columnId: modalColumnId,
    });
    activeColumnId = modalColumnId;
    setState(nextState);
    showToast(`Created ${task.key}`);
  }
  closeTaskModal();
});

els.btnDeleteTask.addEventListener('click', () => {
  if (!editingTaskId) return;
  const task = state.tasks.find((t) => t.id === editingTaskId);
  if (!task) return;
  setState(deleteTask(state, editingTaskId));
  closeTaskModal();
  showToast(`Deleted ${task.key}`);
});

els.btnCancelTask.addEventListener('click', closeTaskModal);
els.btnCloseTask.addEventListener('click', closeTaskModal);
els.taskModal.addEventListener('click', (e) => {
  if (e.target === els.taskModal) closeTaskModal();
});

// Settings modal events
els.btnCloseSettings.addEventListener('click', closeSettingsModal);
els.settingsModal.addEventListener('click', (e) => {
  if (e.target === els.settingsModal) closeSettingsModal();
});

els.columnsManager.addEventListener('click', (e) => {
  const row = e.target.closest('[data-manage-col]');
  if (!row) return;
  const colId = row.dataset.manageCol;

  const moveBtn = e.target.closest('[data-move-col]');
  if (moveBtn) {
    setState(reorderColumn(state, colId, Number(moveBtn.dataset.moveCol)));
    return;
  }

  const delBtn = e.target.closest('[data-delete-col]');
  if (delBtn) {
    const col = state.columns.find((c) => c.id === colId);
    const taskCount = state.tasks.filter((t) => t.columnId === colId).length;
    const message =
      taskCount > 0
        ? `Delete "${col?.title}"? Its ${taskCount} task(s) will move to the first column.`
        : `Delete column "${col?.title}"?`;
    if (window.confirm(message)) {
      setState(deleteColumn(state, colId));
      showToast(`Deleted "${col?.title}"`);
    }
  }
});

els.columnsManager.addEventListener('change', (e) => {
  const input = e.target.closest('[data-rename-col]');
  if (!input) return;
  const colId = input.dataset.renameCol;
  const nextTitle = input.value.trim();
  if (!nextTitle) {
    renderColumnsManager();
    return;
  }
  setState(renameColumn(state, colId, nextTitle));
  showToast('Column renamed');
});

els.addColumnForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = els.newColumnInput.value.trim();
  if (!title) return;
  const { state: nextState } = addColumn(state, title);
  els.newColumnInput.value = '';
  setState(nextState);
  showToast(`Added "${title}"`);
});

els.btnExport.addEventListener('click', () => {
  const json = exportStateJson(state);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `ryans-life-backup-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup exported');
});

els.inputImport.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const imported = importStateJson(text);
    setState(imported);
    showToast(`Imported ${imported.tasks.length} tasks`);
    closeSettingsModal();
  } catch (err) {
    showToast(err.message || 'Could not import file');
  } finally {
    els.inputImport.value = '';
  }
});

els.btnResetEmpty.addEventListener('click', () => {
  if (window.confirm('Clear all tasks from this device?')) {
    setState(clearAllTasks(state));
    closeSettingsModal();
    showToast('All tasks cleared');
  }
});

// Global shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeTaskModal();
    closeSettingsModal();
    return;
  }
  const tag = document.activeElement?.tagName;
  if (
    e.key === 'n' &&
    !e.metaKey &&
    !e.ctrlKey &&
    tag !== 'INPUT' &&
    tag !== 'TEXTAREA' &&
    els.taskModal.classList.contains('hidden') &&
    els.settingsModal.classList.contains('hidden')
  ) {
    e.preventDefault();
    openCreateTaskModal(activeColumnId);
  }
});

// Service Worker registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

initTheme();
render();
