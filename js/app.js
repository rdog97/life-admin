import {
  PRIORITY_META,
  addColumn,
  addTask,
  advanceTaskColumn,
  clearAllTasks,
  clearSampleTasks,
  createId,
  deleteColumn,
  deleteTask,
  exportStateJson,
  extractImportedMedia,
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
import {
  clearAllImagesData,
  compressImageFile,
  deleteImagesData,
  getCachedImageData,
  getImageData,
  getImagesMap,
  saveImageData,
} from './media.js';
import {
  applyFormatAction,
  getChecklistStats,
  handleListEnter,
  renderNotesHtml,
  toggleChecklistItem,
} from './editor.js';

const THEME_KEY = 'life-jira-theme';

let state = loadState();
let activeColumnId = getSortedColumns(state)[0]?.id || null;
let searchQuery = '';
let priorityFilter = 'all';
let editingTaskId = null;
let modalPriority = 'medium';
let modalColumnId = activeColumnId;
let modalImages = [];
let pendingAddedImageIds = [];
let pendingRemovedImageIds = [];
let lightboxImages = [];
let lightboxIndex = 0;
let notesPreviewMode = false;
let toastTimer = null;
let toastHideTimer = null;
let pendingCardAnim = null; // { taskId, type: 'enter' | 'land' }
let pendingBumpColumns = new Set();
let pendingCheckAnim = null; // { taskId, idx }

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
  taskDescPreview: document.getElementById('task-desc-preview'),
  notesToolbar: document.getElementById('notes-toolbar'),
  btnNotesPreview: document.getElementById('btn-notes-preview'),
  taskDueInput: document.getElementById('task-due-input'),
  duePresets: document.getElementById('due-presets'),
  taskPhotoInput: document.getElementById('task-photo-input'),
  taskPhotosGrid: document.getElementById('task-photos-grid'),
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

  // Lightbox
  lightboxModal: document.getElementById('lightbox-modal'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxCaption: document.getElementById('lightbox-caption'),
  btnCloseLightbox: document.getElementById('btn-close-lightbox'),
  btnLightboxPrev: document.getElementById('btn-lightbox-prev'),
  btnLightboxNext: document.getElementById('btn-lightbox-next'),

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

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function animateModalClose(modalEl, onDone) {
  if (modalEl.classList.contains('hidden')) {
    onDone?.();
    return;
  }
  if (prefersReducedMotion()) {
    modalEl.classList.remove('is-closing');
    modalEl.classList.add('hidden');
    onDone?.();
    return;
  }
  if (modalEl.classList.contains('is-closing')) return;
  modalEl.classList.add('is-closing');
  setTimeout(() => {
    modalEl.classList.remove('is-closing');
    modalEl.classList.add('hidden');
    onDone?.();
  }, 130);
}

function showToast(message) {
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  els.toast.classList.remove('is-hiding');
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');

  toastTimer = setTimeout(() => {
    if (prefersReducedMotion()) {
      els.toast.classList.add('hidden');
      return;
    }
    els.toast.classList.add('is-hiding');
    toastHideTimer = setTimeout(() => {
      els.toast.classList.remove('is-hiding');
      els.toast.classList.add('hidden');
    }, 140);
  }, 2200);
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
      const bumpClass = pendingBumpColumns.has(col.id) ? ' anim-bump' : '';
      return `
        <button class="col-tab ${isActive ? 'active' : ''}" type="button" data-col-tab="${escapeHtml(col.id)}">
          <span>${escapeHtml(col.title)}</span>
          <span class="tab-count${bumpClass}">${count}</span>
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
                const showRank = task.priority !== 'urgent' && bucketSizes[task.priority] > 1;
                const due = formatDueBadge(task.dueDate, { isDone: isDoneColumn(col) });
                const dueHtml = due
                  ? `<span class="due-badge due-${escapeHtml(due.tone)}">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>
                      <span>${escapeHtml(due.label)}</span>
                    </span>`
                  : '';
                const checkStats = getChecklistStats(task.description);
                const checkHtml =
                  checkStats.total > 0
                    ? `<span class="check-progress-badge ${checkStats.done === checkStats.total ? 'all-done' : ''}">&#9745; ${checkStats.done}/${checkStats.total}</span>`
                    : '';
                const notesHtml = task.description
                  ? renderNotesHtml(task.description, { interactive: true, taskId: task.id })
                  : '';
                const advanceHtml = nextCol
                  ? `<button class="card-advance" type="button" data-advance-id="${escapeHtml(task.id)}" title="Move to ${escapeHtml(nextCol.title)}">
                      <span>${escapeHtml(nextCol.title)}</span>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                    </button>`
                  : '';

                const taskImages = Array.isArray(task.images) ? task.images : [];
                let thumbsHtml = '';
                if (taskImages.length > 0) {
                  const previewList = taskImages.slice(0, 3);
                  const extraCount = taskImages.length - previewList.length;
                  thumbsHtml = `
                    <div class="card-thumbs">
                      ${previewList
                        .map((img, idx) => {
                          const src = getCachedImageData(img.id);
                          return `<button type="button" class="card-thumb-btn" data-open-photo-task="${escapeHtml(task.id)}" data-open-photo-idx="${idx}" aria-label="View photo ${idx + 1}">
                            ${src ? `<img src="${src}" alt="${escapeHtml(img.name)}" loading="lazy" />` : ''}
                          </button>`;
                        })
                        .join('')}
                      ${
                        extraCount > 0
                          ? `<button type="button" class="card-thumb-more" data-open-photo-task="${escapeHtml(task.id)}" data-open-photo-idx="3" aria-label="View ${extraCount} more photos">+${extraCount}</button>`
                          : ''
                      }
                    </div>
                  `;
                }

                const metaBadgesHtml =
                  dueHtml || checkHtml
                    ? `<div class="card-meta-badges">${dueHtml}${checkHtml}</div>`
                    : '';

                const cardAnimClass =
                  pendingCardAnim && pendingCardAnim.taskId === task.id
                    ? ` anim-${pendingCardAnim.type}`
                    : '';

                return `
                  <article class="task-card priority-${escapeHtml(task.priority)}${cardAnimClass}" data-task-id="${escapeHtml(task.id)}" data-priority="${escapeHtml(task.priority)}" tabindex="0">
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
                    ${notesHtml ? `<div class="card-desc">${notesHtml}</div>` : ''}
                    ${thumbsHtml}
                    ${
                      metaBadgesHtml || advanceHtml
                        ? `<div class="card-actions">${metaBadgesHtml}${advanceHtml}</div>`
                        : ''
                    }
                  </article>
                `;
              })
              .join('');

      const colBumpClass = pendingBumpColumns.has(col.id) ? ' anim-bump' : '';
      return `
        <section class="column" data-column-id="${escapeHtml(col.id)}">
          <div class="column-header">
            <div class="column-heading">
              <h2 class="column-title">${escapeHtml(col.title)}</h2>
              <span class="column-count${colBumpClass}">${tasks.length}</span>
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

  if (pendingCheckAnim) {
    const { taskId, idx } = pendingCheckAnim;
    const btn = els.board.querySelector(
      `.md-check-btn[data-check-task="${CSS.escape(taskId)}"][data-check-idx="${idx}"]`
    );
    btn?.closest('.md-check-item')?.classList.add('anim-check');
  }

  // Clear one-shot animations after applying them
  pendingCardAnim = null;
  pendingBumpColumns = new Set();
  pendingCheckAnim = null;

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

  els.rankControls.classList.toggle(
    'hidden',
    modalPriority === 'urgent' || !sameBucket || bucket.length <= 1
  );
  els.rankPositionLabel.textContent = `#${idx + 1} of ${bucket.length}`;
  els.btnRankUp.disabled = idx <= 0;
  els.btnRankDown.disabled = idx >= bucket.length - 1;
}

function renderModalPhotos() {
  els.taskPhotosGrid.classList.toggle('hidden', modalImages.length === 0);
  if (modalImages.length === 0) {
    els.taskPhotosGrid.innerHTML = '';
    return;
  }

  els.taskPhotosGrid.innerHTML = modalImages
    .map((img, idx) => {
      const src = getCachedImageData(img.id);
      return `
        <div class="photo-thumb-wrap">
          <button type="button" class="photo-thumb-btn" data-modal-photo-idx="${idx}" aria-label="Preview photo ${idx + 1}">
            ${src ? `<img class="photo-thumb-img" src="${src}" alt="${escapeHtml(img.name)}" />` : ''}
          </button>
          <button type="button" class="photo-remove-btn" data-remove-photo-id="${escapeHtml(img.id)}" aria-label="Remove photo">&times;</button>
        </div>
      `;
    })
    .join('');
}

async function openLightbox(imagesList, startIdx = 0) {
  if (!Array.isArray(imagesList) || imagesList.length === 0) return;
  lightboxImages = imagesList;
  lightboxIndex = Math.max(0, Math.min(startIdx, imagesList.length - 1));
  await renderLightbox();
  els.lightboxModal.classList.remove('is-closing');
  els.lightboxModal.classList.remove('hidden');
}

async function renderLightbox() {
  const item = lightboxImages[lightboxIndex];
  if (!item) return;
  const src = getCachedImageData(item.id) || (await getImageData(item.id));
  els.lightboxImg.src = src || '';
  els.lightboxImg.alt = item.name || 'Task attachment';
  els.lightboxCaption.textContent =
    lightboxImages.length > 1
      ? `${lightboxIndex + 1} / ${lightboxImages.length} · ${item.name || 'Photo'}`
      : item.name || 'Photo';

  const hasMulti = lightboxImages.length > 1;
  els.btnLightboxPrev.classList.toggle('hidden', !hasMulti);
  els.btnLightboxNext.classList.toggle('hidden', !hasMulti);
}

function closeLightbox() {
  animateModalClose(els.lightboxModal, () => {
    els.lightboxImg.src = '';
    lightboxImages = [];
  });
}

function autoResizeNotes() {
  els.taskDescInput.style.height = 'auto';
  const nextHeight = Math.min(260, Math.max(96, els.taskDescInput.scrollHeight));
  els.taskDescInput.style.height = `${nextHeight}px`;
}

function renderNotesPreview() {
  const html = renderNotesHtml(els.taskDescInput.value, { interactive: true });
  els.taskDescPreview.innerHTML =
    html || '<span class="notes-preview-empty">No notes yet. Switch back to Edit to add lists or details.</span>';
}

function setNotesPreviewMode(enabled) {
  notesPreviewMode = Boolean(enabled);
  els.taskDescInput.classList.toggle('hidden', notesPreviewMode);
  els.taskDescPreview.classList.toggle('hidden', !notesPreviewMode);
  els.btnNotesPreview.classList.toggle('active', notesPreviewMode);
  els.btnNotesPreview.textContent = notesPreviewMode ? 'Edit' : 'Preview';
  if (notesPreviewMode) {
    renderNotesPreview();
  } else {
    autoResizeNotes();
  }
}

function openCreateTaskModal(defaultColId = activeColumnId) {
  editingTaskId = null;
  modalColumnId = defaultColId || getSortedColumns(state)[0]?.id;
  modalPriority = priorityFilter !== 'all' ? priorityFilter : 'medium';
  modalImages = [];
  pendingAddedImageIds = [];
  pendingRemovedImageIds = [];

  els.taskModalTitle.textContent = 'New Task';
  els.taskModalKey.classList.add('hidden');
  els.taskId.value = '';
  els.taskTitleInput.value = '';
  els.taskDescInput.value = '';
  els.taskDueInput.value = '';
  els.taskPhotoInput.value = '';
  els.btnDeleteTask.classList.add('hidden');
  els.btnSaveTask.textContent = 'Create Task';

  setNotesPreviewMode(false);
  renderModalPickers();
  renderModalPhotos();
  updateModalRankControls();
  els.taskModal.classList.remove('is-closing');
  els.taskModal.classList.remove('hidden');
  requestAnimationFrame(() => {
    autoResizeNotes();
    els.taskTitleInput.focus();
  });
}

function openEditTaskModal(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;

  editingTaskId = task.id;
  modalColumnId = task.columnId;
  modalPriority = task.priority;
  modalImages = Array.isArray(task.images) ? task.images.map((img) => ({ ...img })) : [];
  pendingAddedImageIds = [];
  pendingRemovedImageIds = [];

  els.taskModalTitle.textContent = 'Edit Task';
  els.taskModalKey.textContent = task.key;
  els.taskModalKey.classList.remove('hidden');
  els.taskId.value = task.id;
  els.taskTitleInput.value = task.title;
  els.taskDescInput.value = task.description || '';
  els.taskDueInput.value = task.dueDate || '';
  els.taskPhotoInput.value = '';
  els.btnDeleteTask.classList.remove('hidden');
  els.btnSaveTask.textContent = 'Save';

  setNotesPreviewMode(false);
  renderModalPickers();
  renderModalPhotos();
  updateModalRankControls();
  els.taskModal.classList.remove('is-closing');
  els.taskModal.classList.remove('hidden');
  requestAnimationFrame(() => autoResizeNotes());

  if (modalImages.some((img) => !getCachedImageData(img.id))) {
    getImagesMap(modalImages.map((img) => img.id)).then(() => {
      if (editingTaskId === task.id) renderModalPhotos();
    });
  }
}

function closeTaskModal({ discardPending = true } = {}) {
  if (discardPending && pendingAddedImageIds.length > 0) {
    deleteImagesData(pendingAddedImageIds);
  }
  editingTaskId = null;
  modalImages = [];
  pendingAddedImageIds = [];
  pendingRemovedImageIds = [];
  animateModalClose(els.taskModal);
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
  els.settingsModal.classList.remove('is-closing');
  els.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  animateModalClose(els.settingsModal);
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
    if (!prevTask) return;

    const commitAdvance = () => {
      const nextState = advanceTaskColumn(state, taskId);
      const updatedTask = nextState.tasks.find((t) => t.id === taskId);
      const targetCol = nextState.columns.find((c) => c.id === updatedTask?.columnId);
      pendingCardAnim = { taskId, type: 'land' };
      pendingBumpColumns = new Set([prevTask.columnId, targetCol?.id].filter(Boolean));
      setState(nextState);
      if (targetCol) {
        maybeCelebrateDone(prevTask.columnId, targetCol.id, nextState);
        showToast(`Moved ${prevTask.key} -> ${targetCol.title}`);
      }
    };

    const cardEl = advBtn.closest('.task-card');
    if (cardEl && !prefersReducedMotion()) {
      cardEl.classList.add('anim-exit-right');
      setTimeout(commitAdvance, 115);
    } else {
      commitAdvance();
    }
    return;
  }

  if (e.target.closest('.drag-handle')) return;

  const checkBtn = e.target.closest('.md-check-btn[data-check-task]');
  if (checkBtn) {
    e.stopPropagation();
    const taskId = checkBtn.dataset.checkTask;
    const idx = Number(checkBtn.dataset.checkIdx);
    const task = state.tasks.find((t) => t.id === taskId);
    if (task) {
      const nextDesc = toggleChecklistItem(task.description, idx);
      pendingCheckAnim = { taskId, idx };
      setState(updateTask(state, taskId, { description: nextDesc }));
    }
    return;
  }

  if (e.target.closest('a[href]')) {
    e.stopPropagation();
    return;
  }

  const photoBtn = e.target.closest('[data-open-photo-task]');
  if (photoBtn) {
    e.stopPropagation();
    const task = state.tasks.find((t) => t.id === photoBtn.dataset.openPhotoTask);
    if (task && Array.isArray(task.images) && task.images.length > 0) {
      openLightbox(task.images, Number(photoBtn.dataset.openPhotoIdx) || 0);
    }
    return;
  }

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
      pendingCardAnim = { taskId, type: 'land' };
      if (dragged.columnId !== columnId) {
        pendingBumpColumns = new Set([dragged.columnId, columnId]);
      }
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
    pendingCardAnim = { taskId, type: 'land' };
    if (dragged.columnId !== columnId) {
      pendingBumpColumns = new Set([dragged.columnId, columnId]);
    }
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
  pendingCardAnim = { taskId: editingTaskId, type: 'land' };
  setState(nudgeTaskRank(state, editingTaskId, -1));
  updateModalRankControls();
});

els.btnRankDown.addEventListener('click', () => {
  if (!editingTaskId) return;
  pendingCardAnim = { taskId: editingTaskId, type: 'land' };
  setState(nudgeTaskRank(state, editingTaskId, 1));
  updateModalRankControls();
});

els.duePresets.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-due-offset]');
  if (!btn) return;
  const offset = btn.dataset.dueOffset;
  els.taskDueInput.value = offset === 'clear' ? '' : getLocalDateString(Number(offset));
});

// Notes smart list continuation, auto-grow, toolbar & interactive preview
function tryApplyListEnter(event) {
  const res = handleListEnter(
    els.taskDescInput.value,
    els.taskDescInput.selectionStart,
    els.taskDescInput.selectionEnd
  );
  if (!res) return;
  event.preventDefault();
  els.taskDescInput.value = res.value;
  els.taskDescInput.setSelectionRange(res.caret, res.caret);
  autoResizeNotes();
}

els.taskDescInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    tryApplyListEnter(e);
  }
});

els.taskDescInput.addEventListener('beforeinput', (e) => {
  if (e.inputType === 'insertLineBreak') {
    tryApplyListEnter(e);
  }
});

els.taskDescInput.addEventListener('input', autoResizeNotes);

// Keep iOS keyboard open & selection intact when tapping formatting buttons
els.notesToolbar.addEventListener('pointerdown', (e) => {
  if (e.target.closest('[data-fmt]')) {
    e.preventDefault();
  }
});

els.notesToolbar.addEventListener('click', (e) => {
  const fmtBtn = e.target.closest('[data-fmt]');
  if (!fmtBtn) return;

  if (notesPreviewMode) {
    setNotesPreviewMode(false);
  }
  const input = els.taskDescInput;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  const next = applyFormatAction(input.value, start, end, fmtBtn.dataset.fmt);
  input.value = next.value;
  input.focus();
  input.setSelectionRange(next.start, next.end);
  autoResizeNotes();
});

els.btnNotesPreview.addEventListener('click', () => {
  setNotesPreviewMode(!notesPreviewMode);
});

els.taskDescPreview.addEventListener('click', (e) => {
  const checkBtn = e.target.closest('.md-check-btn[data-check-idx]');
  if (!checkBtn) return;
  const idx = Number(checkBtn.dataset.checkIdx);
  els.taskDescInput.value = toggleChecklistItem(els.taskDescInput.value, idx);
  renderNotesPreview();
  const nextBtn = els.taskDescPreview.querySelector(`.md-check-btn[data-check-idx="${idx}"]`);
  nextBtn?.closest('.md-check-item')?.classList.add('anim-check');
});

els.taskPhotoInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (files.length === 0) return;

  showToast(files.length === 1 ? 'Adding photo...' : `Adding ${files.length} photos...`);
  let added = 0;

  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    try {
      const dataUrl = await compressImageFile(file);
      const id = createId('img');
      await saveImageData(id, dataUrl);
      modalImages.push({
        id,
        name: file.name || 'Photo',
        createdAt: Date.now(),
      });
      pendingAddedImageIds.push(id);
      added++;
    } catch {
      // Skip unreadable files gracefully
    }
  }

  els.taskPhotoInput.value = '';
  renderModalPhotos();
  if (added > 0) {
    showToast(added === 1 ? 'Photo added' : `${added} photos added`);
  } else {
    showToast('Could not read photo');
  }
});

els.taskPhotosGrid.addEventListener('click', (e) => {
  const removeBtn = e.target.closest('[data-remove-photo-id]');
  if (removeBtn) {
    const imgId = removeBtn.dataset.removePhotoId;
    modalImages = modalImages.filter((img) => img.id !== imgId);
    if (pendingAddedImageIds.includes(imgId)) {
      pendingAddedImageIds = pendingAddedImageIds.filter((id) => id !== imgId);
      deleteImagesData([imgId]);
    } else {
      pendingRemovedImageIds.push(imgId);
    }
    renderModalPhotos();
    return;
  }

  const previewBtn = e.target.closest('[data-modal-photo-idx]');
  if (previewBtn) {
    openLightbox(modalImages, Number(previewBtn.dataset.modalPhotoIdx) || 0);
  }
});

els.btnCloseLightbox.addEventListener('click', closeLightbox);
els.lightboxModal.addEventListener('click', (e) => {
  if (e.target === els.lightboxModal || e.target.classList.contains('lightbox-stage')) {
    closeLightbox();
  }
});
els.btnLightboxPrev.addEventListener('click', () => {
  if (lightboxImages.length <= 1) return;
  lightboxIndex = (lightboxIndex - 1 + lightboxImages.length) % lightboxImages.length;
  renderLightbox();
});
els.btnLightboxNext.addEventListener('click', () => {
  if (lightboxImages.length <= 1) return;
  lightboxIndex = (lightboxIndex + 1) % lightboxImages.length;
  renderLightbox();
});

els.taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = els.taskTitleInput.value.trim();
  if (!title) return;
  const description = els.taskDescInput.value;
  const dueDate = els.taskDueInput.value;
  const images = modalImages.map((img) => ({ ...img }));

  if (editingTaskId) {
    const prevTask = state.tasks.find((t) => t.id === editingTaskId);
    const nextState = updateTask(state, editingTaskId, {
      title,
      description,
      dueDate,
      images,
      priority: modalPriority,
      columnId: modalColumnId,
    });
    if (pendingRemovedImageIds.length > 0) {
      deleteImagesData(pendingRemovedImageIds);
    }
    pendingCardAnim = { taskId: editingTaskId, type: 'land' };
    if (prevTask && prevTask.columnId !== modalColumnId) {
      pendingBumpColumns = new Set([prevTask.columnId, modalColumnId]);
    }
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
      images,
      priority: modalPriority,
      columnId: modalColumnId,
    });
    activeColumnId = modalColumnId;
    pendingCardAnim = { taskId: task.id, type: 'enter' };
    pendingBumpColumns = new Set([modalColumnId]);
    setState(nextState);
    showToast(`Created ${task.key}`);
  }
  closeTaskModal({ discardPending: false });
});

els.btnDeleteTask.addEventListener('click', () => {
  if (!editingTaskId) return;
  const task = state.tasks.find((t) => t.id === editingTaskId);
  if (!task) return;
  const imageIdsToDelete = [
    ...(Array.isArray(task.images) ? task.images.map((img) => img.id) : []),
    ...pendingAddedImageIds,
  ];
  deleteImagesData(imageIdsToDelete);
  pendingBumpColumns = new Set([task.columnId]);
  setState(deleteTask(state, editingTaskId));
  closeTaskModal({ discardPending: false });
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

els.btnExport.addEventListener('click', async () => {
  const allImageIds = state.tasks.flatMap((t) =>
    Array.isArray(t.images) ? t.images.map((img) => img.id) : []
  );
  const mediaMap = allImageIds.length > 0 ? await getImagesMap(allImageIds) : null;
  const json = exportStateJson(state, mediaMap);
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
    const mediaMap = extractImportedMedia(text);
    await Promise.all(
      Object.entries(mediaMap).map(([id, dataUrl]) =>
        typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')
          ? saveImageData(id, dataUrl)
          : Promise.resolve()
      )
    );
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
    clearAllImagesData();
    setState(clearAllTasks(state));
    closeSettingsModal();
    showToast('All tasks cleared');
  }
});

// Global shortcuts
window.addEventListener('keydown', (e) => {
  if (!els.lightboxModal.classList.contains('hidden')) {
    if (e.key === 'Escape') {
      closeLightbox();
    } else if (e.key === 'ArrowLeft' && lightboxImages.length > 1) {
      lightboxIndex = (lightboxIndex - 1 + lightboxImages.length) % lightboxImages.length;
      renderLightbox();
    } else if (e.key === 'ArrowRight' && lightboxImages.length > 1) {
      lightboxIndex = (lightboxIndex + 1) % lightboxImages.length;
      renderLightbox();
    }
    return;
  }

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

async function hydrateStoredImages() {
  const ids = state.tasks.flatMap((t) =>
    Array.isArray(t.images) ? t.images.map((img) => img.id) : []
  );
  if (ids.length === 0) return;
  await getImagesMap(ids);
  render();
}

initTheme();
render();
hydrateStoredImages();
