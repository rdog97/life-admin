/**
 * Pure smart-list editing helpers + safe lightweight Markdown renderer
 * for Ryan's Life task notes (zero dependencies, rock-solid on iOS Safari).
 */

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Compute the next textarea value + caret position when Enter is pressed.
 * Returns null if normal newline behavior should run.
 */
export function handleListEnter(value, selectionStart, selectionEnd) {
  if (selectionStart !== selectionEnd) return null;

  const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
  const lineEndIdx = value.indexOf('\n', selectionStart);
  const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
  const beforeCaretOnLine = value.slice(lineStart, selectionStart);
  const fullLine = value.slice(lineStart, lineEnd);

  // 1. Checklist item: "- [ ] " or "- [x] "
  const checkMatch = /^(\s*)([-*])\s+\[([ xX])\]\s(.*)$/.exec(beforeCaretOnLine);
  if (checkMatch) {
    const [, indent, bullet, , contentBefore] = checkMatch;
    const isEmptyItem = contentBefore.trim() === '' && fullLine.slice(selectionStart - lineStart).trim() === '';
    if (isEmptyItem) {
      const nextValue = value.slice(0, lineStart) + value.slice(lineEnd);
      return { value: nextValue, caret: lineStart };
    }
    const insertion = `\n${indent}${bullet} [ ] `;
    const nextValue = value.slice(0, selectionStart) + insertion + value.slice(selectionEnd);
    return { value: nextValue, caret: selectionStart + insertion.length };
  }

  // 2. Numbered list item: "1. " or "1) "
  const numMatch = /^(\s*)(\d+)([.)])\s(.*)$/.exec(beforeCaretOnLine);
  if (numMatch) {
    const [, indent, numStr, delim, contentBefore] = numMatch;
    const isEmptyItem = contentBefore.trim() === '' && fullLine.slice(selectionStart - lineStart).trim() === '';
    if (isEmptyItem) {
      const nextValue = value.slice(0, lineStart) + value.slice(lineEnd);
      return { value: nextValue, caret: lineStart };
    }
    const nextNum = Number(numStr) + 1;
    const insertion = `\n${indent}${nextNum}${delim} `;
    const nextValue = value.slice(0, selectionStart) + insertion + value.slice(selectionEnd);
    return { value: nextValue, caret: selectionStart + insertion.length };
  }

  // 3. Bullet list item: "- " or "* " or "• "
  const bulletMatch = /^(\s*)([-*•])\s(.*)$/.exec(beforeCaretOnLine);
  if (bulletMatch) {
    const [, indent, bullet, contentBefore] = bulletMatch;
    const isEmptyItem = contentBefore.trim() === '' && fullLine.slice(selectionStart - lineStart).trim() === '';
    if (isEmptyItem) {
      const nextValue = value.slice(0, lineStart) + value.slice(lineEnd);
      return { value: nextValue, caret: lineStart };
    }
    const normalizedBullet = bullet === '•' ? '-' : bullet;
    const insertion = `\n${indent}${normalizedBullet} `;
    const nextValue = value.slice(0, selectionStart) + insertion + value.slice(selectionEnd);
    return { value: nextValue, caret: selectionStart + insertion.length };
  }

  return null;
}

/**
 * Apply a toolbar formatting action ('ol' | 'ul' | 'check' | 'bold') to textarea value/selection.
 */
export function applyFormatAction(value, selectionStart, selectionEnd, action) {
  if (action === 'bold') {
    const selected = value.slice(selectionStart, selectionEnd);
    if (selected.startsWith('**') && selected.endsWith('**') && selected.length >= 4) {
      const unwrapped = selected.slice(2, -2);
      const nextValue = value.slice(0, selectionStart) + unwrapped + value.slice(selectionEnd);
      return { value: nextValue, start: selectionStart, end: selectionStart + unwrapped.length };
    }
    const inner = selected || 'bold text';
    const wrapped = `**${inner}**`;
    const nextValue = value.slice(0, selectionStart) + wrapped + value.slice(selectionEnd);
    return {
      value: nextValue,
      start: selectionStart + 2,
      end: selectionStart + 2 + inner.length,
    };
  }

  const blockStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const blockEndIdx = value.indexOf('\n', selectionEnd);
  const blockEnd = blockEndIdx === -1 ? value.length : blockEndIdx;
  const lines = value.slice(blockStart, blockEnd).split('\n');

  const stripPrefix = (line) =>
    line
      .replace(/^(\s*)[-*]\s+\[[ xX]\]\s+/, '$1')
      .replace(/^(\s*)\d+[.)]\s+/, '$1')
      .replace(/^(\s*)[-*•]\s+/, '$1');

  let transformed;
  if (action === 'ol') {
    const allNumbered = lines.every((l) => /^\s*\d+[.)]\s/.test(l));
    transformed = allNumbered
      ? lines.map(stripPrefix)
      : lines.map((l, i) => {
          const clean = stripPrefix(l);
          const indentMatch = /^(\s*)(.*)$/.exec(clean);
          return `${indentMatch[1]}${i + 1}. ${indentMatch[2]}`;
        });
  } else if (action === 'ul') {
    const allBulleted = lines.every((l) => /^\s*[-*•]\s(?!\[[ xX]\])/.test(l));
    transformed = allBulleted
      ? lines.map(stripPrefix)
      : lines.map((l) => {
          const clean = stripPrefix(l);
          const indentMatch = /^(\s*)(.*)$/.exec(clean);
          return `${indentMatch[1]}- ${indentMatch[2]}`;
        });
  } else if (action === 'check') {
    const allChecked = lines.every((l) => /^\s*[-*]\s+\[[ xX]\]\s/.test(l));
    transformed = allChecked
      ? lines.map(stripPrefix)
      : lines.map((l) => {
          const clean = stripPrefix(l);
          const indentMatch = /^(\s*)(.*)$/.exec(clean);
          return `${indentMatch[1]}- [ ] ${indentMatch[2]}`;
        });
  } else {
    return { value, start: selectionStart, end: selectionEnd };
  }

  const joined = transformed.join('\n');
  const nextValue = value.slice(0, blockStart) + joined + value.slice(blockEnd);
  const caret = blockStart + joined.length;
  return { value: nextValue, start: caret, end: caret };
}

/**
 * Toggle the Nth checklist item (0-indexed) inside a markdown notes string.
 */
export function toggleChecklistItem(text, targetIndex) {
  const lines = String(text || '').split('\n');
  let seen = 0;
  const nextLines = lines.map((line) => {
    const match = /^(\s*[-*]\s+\[)([ xX])(\]\s.*)$/.exec(line);
    if (!match) return line;
    if (seen === targetIndex) {
      seen++;
      const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x';
      return `${match[1]}${nextMark}${match[3]}`;
    }
    seen++;
    return line;
  });
  return nextLines.join('\n');
}

/**
 * Return checklist counts { total, done } for progress display on cards.
 */
export function getChecklistStats(text) {
  const lines = String(text || '').split('\n');
  let total = 0;
  let done = 0;
  for (const line of lines) {
    const match = /^\s*[-*]\s+\[([ xX])\]\s/.exec(line);
    if (match) {
      total++;
      if (match[1].toLowerCase() === 'x') done++;
    }
  }
  return { total, done };
}

function renderInline(rawText) {
  let html = escapeHtml(rawText);
  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic
  html = html.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
  // Auto-link http(s) URLs
  html = html.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return html;
}

/**
 * Render safe formatted HTML for notes (ordered lists, bullet lists, interactive checklists, bold/italic/links).
 */
export function renderNotesHtml(text, { interactive = false, taskId = '' } = {}) {
  const raw = String(text || '').trim();
  if (!raw) return '';

  const lines = raw.split('\n');
  const blocks = [];
  let listType = null; // 'ul' | 'ol' | 'check'
  let listItems = [];
  let checkIndex = 0;

  function flushList() {
    if (!listType || listItems.length === 0) return;
    if (listType === 'ol') {
      blocks.push(`<ol class="md-ol">${listItems.join('')}</ol>`);
    } else if (listType === 'check') {
      blocks.push(`<ul class="md-checklist">${listItems.join('')}</ul>`);
    } else {
      blocks.push(`<ul class="md-ul">${listItems.join('')}</ul>`);
    }
    listType = null;
    listItems = [];
  }

  for (const line of lines) {
    const checkMatch = /^\s*[-*]\s+\[([ xX])\]\s(.*)$/.exec(line);
    if (checkMatch) {
      if (listType !== 'check') {
        flushList();
        listType = 'check';
      }
      const checked = checkMatch[1].toLowerCase() === 'x';
      const idx = checkIndex++;
      const body = renderInline(checkMatch[2]);
      if (interactive) {
        const taskAttr = taskId ? ` data-check-task="${escapeHtml(taskId)}"` : '';
        listItems.push(
          `<li class="md-check-item ${checked ? 'is-checked' : ''}">
            <button type="button" class="md-check-btn" data-check-idx="${idx}"${taskAttr} aria-pressed="${checked}">
              <span class="md-check-box" aria-hidden="true">${checked ? '&#10003;' : ''}</span>
              <span class="md-check-text">${body}</span>
            </button>
          </li>`
        );
      } else {
        listItems.push(
          `<li class="md-check-item ${checked ? 'is-checked' : ''}">
            <span class="md-check-box" aria-hidden="true">${checked ? '&#10003;' : ''}</span>
            <span class="md-check-text">${body}</span>
          </li>`
        );
      }
      continue;
    }

    const numMatch = /^\s*(\d+)[.)]\s(.*)$/.exec(line);
    if (numMatch) {
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
      }
      listItems.push(`<li>${renderInline(numMatch[2])}</li>`);
      continue;
    }

    const bulletMatch = /^\s*[-*•]\s(.*)$/.exec(line);
    if (bulletMatch) {
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
      }
      listItems.push(`<li>${renderInline(bulletMatch[1])}</li>`);
      continue;
    }

    flushList();
    if (line.trim() === '') {
      blocks.push('<div class="md-spacer"></div>');
    } else {
      blocks.push(`<p class="md-p">${renderInline(line)}</p>`);
    }
  }

  flushList();
  return blocks.join('');
}
