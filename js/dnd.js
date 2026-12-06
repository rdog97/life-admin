/**
 * Lightweight pointer + touch drag-and-drop for Kanban cards.
 * - On desktop: drag any card via its drag handle or mouse drag.
 * - On iPhone touch: drag from the card's grip handle (.drag-handle) so normal vertical/horizontal scrolling never conflicts!
 */
export function attachBoardDnD(boardEl, { onDrop }) {
  let activeDrag = null;

  function cleanup() {
    if (!activeDrag) return;
    const { ghost, sourceCard } = activeDrag;
    if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
    if (sourceCard) sourceCard.classList.remove('is-dragging');
    clearIndicators();
    document.body.classList.remove('dragging-active');
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleCancel);
    activeDrag = null;
  }

  function clearIndicators() {
    boardEl.querySelectorAll('.drop-before, .drop-after, .column-drop-target').forEach((el) => {
      el.classList.remove('drop-before', 'drop-after', 'column-drop-target');
    });
  }

  function findDropTarget(clientX, clientY) {
    const elements = document.elementsFromPoint(clientX, clientY);
    const cardEl = elements.find(
      (el) => el.classList?.contains('task-card') && el.dataset.taskId !== activeDrag?.taskId
    );
    const columnEl = elements.find((el) => el.classList?.contains('column'));

    if (!columnEl) return null;
    const columnId = columnEl.dataset.columnId;

    if (cardEl && cardEl.closest('.column') === columnEl) {
      const rect = cardEl.getBoundingClientRect();
      const position = clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      return {
        columnEl,
        columnId,
        cardEl,
        targetTaskId: cardEl.dataset.taskId,
        targetPriority: cardEl.dataset.priority,
        position,
      };
    }

    return {
      columnEl,
      columnId,
      cardEl: null,
      targetTaskId: null,
      targetPriority: null,
      position: 'end',
    };
  }

  function startDrag(cardEl, event) {
    const rect = cardEl.getBoundingClientRect();
    const ghost = cardEl.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.style.width = `${rect.width}px`;
    ghost.style.left = `${rect.left}px`;
    ghost.style.top = `${rect.top}px`;
    document.body.appendChild(ghost);

    cardEl.classList.add('is-dragging');
    document.body.classList.add('dragging-active');

    activeDrag = {
      taskId: cardEl.dataset.taskId,
      sourceCard: cardEl,
      ghost,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      lastTarget: null,
    };

    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
  }

  function handleMove(event) {
    if (!activeDrag) return;
    event.preventDefault();

    const { ghost, offsetX, offsetY } = activeDrag;
    ghost.style.left = `${event.clientX - offsetX}px`;
    ghost.style.top = `${event.clientY - offsetY}px`;

    clearIndicators();
    const target = findDropTarget(event.clientX, event.clientY);
    activeDrag.lastTarget = target;

    if (!target) return;
    target.columnEl.classList.add('column-drop-target');
    if (target.cardEl) {
      target.cardEl.classList.add(target.position === 'before' ? 'drop-before' : 'drop-after');
    }
  }

  function handleUp() {
    if (!activeDrag) return;
    const { taskId, lastTarget } = activeDrag;
    cleanup();
    if (lastTarget && onDrop) {
      onDrop({
        taskId,
        columnId: lastTarget.columnId,
        targetTaskId: lastTarget.targetTaskId,
        targetPriority: lastTarget.targetPriority,
        position: lastTarget.position,
      });
    }
  }

  function handleCancel() {
    cleanup();
  }

  function handlePointerDown(event) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const handle = event.target.closest('.drag-handle');
    if (!handle) return;
    const cardEl = handle.closest('.task-card');
    if (!cardEl) return;

    event.preventDefault();
    startDrag(cardEl, event);
  }

  boardEl.addEventListener('pointerdown', handlePointerDown);

  return () => {
    cleanup();
    boardEl.removeEventListener('pointerdown', handlePointerDown);
  };
}
