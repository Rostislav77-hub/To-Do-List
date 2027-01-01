// ==========================================
// МОДУЛЬ ЗАДАЧ (TaskService + TaskUI — v1.11.0 PC Final)
// Облегчённые карточки, настраиваемые быстрые кнопки, инлайн-редактирование заметки
// прямо на карточке, вертикальные дневные секции и Undo (включая Ctrl+Z)
// ==========================================
window.TaskService = (() => {
  const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

  function escapeHtml(value) {
    return window.TagService.escapeHtml(value);
  }

  function normalizeTodo(raw) {
    const tagIds = window.TagService.getTodoTagIds(raw);
    const dueDate = raw.due_date || null;
    const dueTime = dueDate
      ? (window.DateService ? window.DateService.normalizeTime(raw.due_time) : (raw.due_time || null))
      : null;
    return {
      id: raw.id,
      text: String(raw.text || ""),
      done: !!raw.done,
      created_at: raw.created_at || new Date().toISOString(),
      updated_at: raw.updated_at || null,
      done_at: raw.done_at || null,
      tag_ids: tagIds,
      tag_id: tagIds[0] || null,
      notes: typeof raw.notes === "string" ? raw.notes : "",
      pinned: !!raw.pinned,
      priority: window.PriorityService ? window.PriorityService.normalize(raw.priority) : (raw.priority ?? null),
      order: typeof raw.order === "number" ? raw.order : null,
      due_date: dueDate,
      due_time: dueTime
    };
  }

  function isSameDay(a, b) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function formatCompactDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";

    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    const time = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

    if (isSameDay(d, now)) return `Сегодня, ${time}`;
    if (isSameDay(d, yesterday)) return `Вчера, ${time}`;
    if (d.getFullYear() === now.getFullYear()) {
      return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
    }
    return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatFullDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const time = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    const date = d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
    return `${date}, ${time}`;
  }

  function renderNotesHtml(notes) {
    const safe = escapeHtml(notes || "");
    const urlRegex = /(https?:\/\/[^\s<]+)/g;
    const withLinks = safe.replace(urlRegex, (rawUrl) => {
      let url = rawUrl;
      let trailing = "";
      while (/[.,!?;:)\]]$/.test(url)) {
        trailing = url.slice(-1) + trailing;
        url = url.slice(0, -1);
      }
      if (!url) return rawUrl;
      const display = url.length > 48 ? url.slice(0, 45) + "…" : url;
      return `<a class="todo-note-link" href="${url}" target="_blank" rel="noopener noreferrer">${display}</a>${trailing}`;
    });
    return withLinks.replace(/\r?\n/g, "<br>");
  }

  return {
    normalizeTodo,
    formatCompactDate,
    formatFullDate,
    renderNotesHtml
  };
})();

window.TaskUI = (() => {
  const UNDO_DURATION_MS = 5000;
  const DEFAULT_CARD_ACTIONS = { tag: false, note: true, due: false, priority: false };

  let ctx = null;
  const pendingDeleteIds = new Set();
  const justCreatedIds = new Set();
  const expandedTitles = new Set();
  let editingTitleId = null;
  let editingNoteId = null;
  let lastTitleTap = { id: null, time: 0 };
  let activeUndo = null; // { id, text, timer }
  let infoToastTimer = null;

  const els = {};

  const ICONS = {
    check: `<svg width="10" height="8" viewBox="0 0 11 9" fill="none"><path d="M1 4l3.5 3.5L10 1" stroke="#0f0e17" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    pin: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/></svg>`,
    tag: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M9 2H3a1 1 0 00-1 1v6l6 6 6-6-5-7z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5.5" cy="6.5" r="1" fill="currentColor"/></svg>`,
    save: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3.5 3.5L13 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    note: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
    calendar: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    flag: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4"/></svg>`,
    flagFilled: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4" fill="currentColor" fill-opacity="0.28"/></svg>`,
    settings: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`,
    del: `<svg width="13" height="13" viewBox="0 0 15 15" fill="none"><path d="M2.5 2.5l10 10M12.5 2.5l-10 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    calendarMini: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    clockMini: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`
  };

  function getCardActionsConfig() {
    const saved = window.UserPrefs?.get?.("cardActions");
    return {
      ...DEFAULT_CARD_ACTIONS,
      ...(saved && typeof saved === "object" ? saved : {})
    };
  }

  function cacheElements() {
    els.undoToast = document.getElementById("undo-toast");
    els.undoText = document.getElementById("undo-toast-text");
    els.undoBtn = document.getElementById("undo-toast-btn");
    els.undoClose = document.getElementById("undo-toast-close");
    els.undoProgress = document.getElementById("undo-toast-progress");
    els.scrollArea = document.getElementById("tasks-scroll-area");
    els.topFixed = document.getElementById("tasks-top-fixed");
  }

  function markJustCreated(todoId) {
    if (!todoId) return;
    justCreatedIds.add(todoId);
    setTimeout(() => justCreatedIds.delete(todoId), 900);
  }

  function getPendingDeleteIds() {
    return pendingDeleteIds;
  }

  function hasPendingDelete() {
    return Boolean(activeUndo);
  }

  function isEditing() {
    return editingTitleId !== null || editingNoteId !== null;
  }

  function cancelActiveEdit() {
    if (!editingTitleId && !editingNoteId) return false;
    editingTitleId = null;
    editingNoteId = null;
    ctx?.onRequestRender();
    return true;
  }

  function resetState() {
    flushPendingDelete();
    justCreatedIds.clear();
    expandedTitles.clear();
    editingTitleId = null;
    editingNoteId = null;
  }

  // ==========================================
  // ИНЛАЙН-РЕДАКТИРОВАНИЕ НАЗВАНИЯ И ЗАМЕТКИ ПРЯМО НА КАРТОЧКЕ
  // ==========================================
  function autoResizeTitleInput(el) {
    if (!el) return;
    el.style.height = "auto";
    const needed = el.scrollHeight + 2;
    el.style.height = Math.min(260, Math.max(34, needed)) + "px";
    el.style.overflowY = needed > 260 ? "auto" : "hidden";
  }

  async function saveInlineTitle(todo, newValue) {
    const trimmed = String(newValue || "").replace(/\r?\n+/g, " ").replace(/\s{2,}/g, " ").trim();
    editingTitleId = null;
    if (!trimmed || trimmed === todo.text) {
      ctx?.onRequestRender();
      return;
    }
    await ctx?.onUpdateTodo(todo.id, {
      text: trimmed,
      updated_at: new Date().toISOString()
    });
  }

  function commitActiveTitleIfOpen() {
    if (!editingTitleId) return;
    const targetId = editingTitleId;
    const todo = ctx?.getTodos().find((t) => t.id === targetId);
    const inputEl = document.querySelector(`.todo-item[data-id="${CSS.escape(targetId)}"] .todo-inline-input`);
    if (todo && inputEl) {
      saveInlineTitle(todo, inputEl.value);
    } else {
      editingTitleId = null;
      ctx?.onRequestRender();
    }
  }

  function startInlineTitleEdit(todoId) {
    if (editingTitleId === todoId) return;
    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    if (editingNoteId) commitActiveNoteIfOpen();
    if (editingTitleId && editingTitleId !== todoId) commitActiveTitleIfOpen();
    editingTitleId = todoId;
    ctx?.onRequestRender();

    const focusInput = () => {
      const inputEl = document.querySelector(`.todo-item[data-id="${CSS.escape(todoId)}"] .todo-inline-input`);
      if (!inputEl) return;
      autoResizeTitleInput(inputEl);
      inputEl.focus();
      try {
        const end = inputEl.value.length;
        inputEl.setSelectionRange(end, end);
      } catch (_) {}
    };

    focusInput();
    requestAnimationFrame(focusInput);
  }
  function autoResizeNoteArea(el) {
    if (!el) return;
    el.style.height = "auto";
    const needed = el.scrollHeight + 2;
    el.style.height = Math.min(200, Math.max(54, needed)) + "px";
    el.style.overflowY = needed > 200 ? "auto" : "hidden";
  }

  async function saveInlineNote(todo, rawValue) {
    const cleaned = String(rawValue || "").replace(/\s+$/, "");
    editingNoteId = null;
    if (cleaned === (todo.notes || "")) {
      ctx?.onRequestRender();
      return;
    }
    await ctx?.onUpdateTodo(todo.id, {
      notes: cleaned,
      updated_at: new Date().toISOString()
    });
  }

  function commitActiveNoteIfOpen() {
    if (!editingNoteId) return;
    const targetId = editingNoteId;
    const todo = ctx?.getTodos().find((t) => t.id === targetId);
    const area = document.querySelector(`.todo-item[data-id="${CSS.escape(targetId)}"] .todo-note-textarea`);
    if (todo && area) {
      saveInlineNote(todo, area.value);
    } else {
      editingNoteId = null;
      ctx?.onRequestRender();
    }
  }

  function startInlineNoteEdit(todoId) {
    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    if (editingNoteId === todoId) {
      commitActiveNoteIfOpen();
      return;
    }
    if (editingTitleId) {
      commitActiveTitleIfOpen();
    }
    if (editingNoteId && editingNoteId !== todoId) {
      commitActiveNoteIfOpen();
    }
    editingNoteId = todoId;
    ctx?.onRequestRender();

    const focusArea = () => {
      const area = document.querySelector(`.todo-item[data-id="${CSS.escape(todoId)}"] .todo-note-textarea`);
      if (!area) return;
      autoResizeNoteArea(area);
      area.focus();
      try {
        const end = area.value.length;
        area.setSelectionRange(end, end);
      } catch (_) {}
    };

    focusArea();
    requestAnimationFrame(focusArea);
  }

  // ==========================================
  // UNDO-УДАЛЕНИЕ (5 СЕКУНД) + ИНФО-ТОСТ ДЛЯ CTRL+Z
  // ==========================================
  function hideUndoToast() {
    if (infoToastTimer) {
      clearTimeout(infoToastTimer);
      infoToastTimer = null;
    }
    els.undoToast?.classList.add("hidden");
    els.undoToast?.classList.remove("is-info-only");
    els.undoBtn?.classList.remove("hidden");
  }

  function showInfoToast(message, durationMs = 2400) {
    if (!els.undoToast || activeUndo) return;
    if (infoToastTimer) clearTimeout(infoToastTimer);
    if (els.undoText) els.undoText.textContent = message;
    els.undoBtn?.classList.add("hidden");
    els.undoToast.classList.add("is-info-only");
    if (els.undoProgress) {
      els.undoProgress.style.animation = "none";
      void els.undoProgress.offsetWidth;
      els.undoProgress.style.animation = `undoCountdown ${durationMs}ms linear forwards`;
    }
    els.undoToast.classList.remove("hidden");
    infoToastTimer = setTimeout(() => {
      infoToastTimer = null;
      if (!activeUndo) hideUndoToast();
    }, durationMs);
  }

  function showUndoToast(todoText) {
    if (!els.undoToast) return;
    if (infoToastTimer) {
      clearTimeout(infoToastTimer);
      infoToastTimer = null;
    }
    const shortTitle = todoText.length > 34 ? todoText.slice(0, 32) + "…" : todoText;
    if (els.undoText) {
      els.undoText.textContent = `Удалено: «${shortTitle}»`;
    }
    els.undoBtn?.classList.remove("hidden");
    els.undoToast.classList.remove("is-info-only");

    if (els.undoProgress) {
      els.undoProgress.style.animation = "none";
      void els.undoProgress.offsetWidth;
      els.undoProgress.style.animation = `undoCountdown ${UNDO_DURATION_MS}ms linear forwards`;
    }

    els.undoToast.classList.remove("hidden");
  }

  function flushPendingDelete() {
    if (!activeUndo) return;
    const { id, timer } = activeUndo;
    clearTimeout(timer);
    activeUndo = null;
    pendingDeleteIds.delete(id);
    hideUndoToast();
    ctx?.onCommitDelete(id);
  }

  function undoDelete() {
    if (!activeUndo) return false;
    const { id, timer } = activeUndo;
    clearTimeout(timer);
    activeUndo = null;
    pendingDeleteIds.delete(id);
    hideUndoToast();
    ctx?.onRequestRender();
    return true;
  }

  function requestSoftDelete(li, todo) {
    if (!todo) return;
    if (activeUndo && activeUndo.id !== todo.id) {
      flushPendingDelete();
    }
    if (editingTitleId === todo.id) editingTitleId = null;
    if (editingNoteId === todo.id) editingNoteId = null;

    const finalizeHide = () => {
      pendingDeleteIds.add(todo.id);
      ctx?.onRequestRender();
      showUndoToast(todo.text);

      const timer = setTimeout(() => {
        if (activeUndo && activeUndo.id === todo.id) {
          flushPendingDelete();
        }
      }, UNDO_DURATION_MS);

      activeUndo = { id: todo.id, text: todo.text, timer };
    };

    if (li && li.isConnected) {
      li.classList.add("removing");
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        finalizeHide();
      };
      li.addEventListener("animationend", done, { once: true });
      setTimeout(done, 420);
    } else {
      finalizeHide();
    }
  }

  function requestSoftDeleteById(todoId) {
    const todo = ctx?.getTodos().find((t) => t.id === todoId);
    if (!todo) return;
    const li = document.querySelector(`.todo-item[data-id="${CSS.escape(todoId)}"]`);
    requestSoftDelete(li, todo);
  }

  // ==========================================
  // РЕНДЕР ОБЛЕГЧЁННЫХ КАРТОЧЕК (БЕЗ МЕРЦАНИЯ)
  // ==========================================
  function buildTagsRowHtml(todo, validIdSet) {
    const tags = ctx.getTags();
    const todoTagIds = window.TagService.getTodoTagIds(todo, validIdSet);
    const todoTags = todoTagIds.map((id) => tags.find((t) => t.id === id)).filter(Boolean);

    const pillsHtml = todoTags
      .map((tag) => window.TagService.renderPill(tag, { clickable: true, extraClass: "item-tag-pill" }))
      .join("");

    const tagTriggerHtml = todoTags.length === 0
      ? `<button class="add-tag-to-item" type="button" title="Добавить тег" aria-label="Добавить тег">+ тег</button>`
      : (todoTags.length < window.TagService.MAX_TAGS_PER_TODO
          ? `<button class="card-tag-plus" type="button" title="Добавить или изменить теги" aria-label="Добавить тег">+</button>`
          : "");

    return {
      html: `${pillsHtml}${tagTriggerHtml}`,
      count: todoTags.length,
      signature: todoTags.map((t) => `${t.id}:${t.name}:${t.color}:${t.icon}`).join("|")
    };
  }

  function bindTagRowHandlers(container, todoId) {
    container.querySelectorAll(".item-tag-pill, .add-tag-to-item, .card-tag-plus").forEach((trigger) => {
      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        window.TagUI.openPopover({ mode: "todo", todoId, anchorEl: trigger });
      });
    });
  }

  function computeCardKeys(todo, validIdSet, hideDueDate = false) {
    const { html: tagsRowHtml, count: tagsCount, signature: tagsSig } = buildTagsRowHtml(todo, validIdSet);
    const actCfg = getCardActionsConfig();
    const isEditingTitle = editingTitleId === todo.id;
    const isEditingNote = editingNoteId === todo.id;
    const isTitleExpanded = expandedTitles.has(todo.id);
    const dueState = todo.due_date && window.DateService
      ? window.DateService.getDueInfo(todo.due_date, todo.done, todo.due_time).state
      : "none";

    const bodyKey = JSON.stringify([
      todo.text,
      todo.done,
      todo.pinned,
      todo.priority ?? null,
      todo.notes || "",
      todo.due_date || null,
      todo.due_time || null,
      dueState,
      Boolean(hideDueDate),
      isEditingTitle,
      isEditingNote,
      isTitleExpanded,
      actCfg.tag,
      actCfg.note,
      actCfg.due,
      actCfg.priority
    ]);

    return {
      tagsRowHtml,
      tagsCount,
      tagsSig,
      bodyKey,
      fullKey: `${bodyKey}::${tagsSig}`
    };
  }

  function createCard(todo, validIdSet, keys = null, options = {}) {
    const hideDueDate = Boolean(options.hideDueDate);
    const k = keys || computeCardKeys(todo, validIdSet, hideDueDate);
    const li = document.createElement("li");
    const hasNotes = Boolean(todo.notes && todo.notes.trim());
    const isEditingTitle = editingTitleId === todo.id;
    const isEditingNote = editingNoteId === todo.id;
    const isNew = justCreatedIds.has(todo.id);
    const actCfg = getCardActionsConfig();

    if (isNew) {
      justCreatedIds.delete(todo.id);
    }

    const prioVal = window.PriorityService ? window.PriorityService.normalize(todo.priority) : (todo.priority ?? null);
    const prioInfo = window.PriorityService ? window.PriorityService.getInfo(prioVal) : { label: "Приоритет", code: "", tone: "none" };

    li.className = [
      "todo-item",
      todo.done ? "done" : "",
      todo.pinned ? "is-pinned" : "",
      prioVal ? `priority-${prioVal}` : "",
      (isEditingTitle || isEditingNote) ? "is-editing" : "",
      isNew ? "is-new" : ""
    ].filter(Boolean).join(" ");
    li.dataset.id = todo.id;
    li._bodyKey = k.bodyKey;
    li._tagsSig = k.tagsSig;
    li._fullKey = k.fullKey;

    if (isNew) {
      li.addEventListener("animationend", () => li.classList.remove("is-new"), { once: true });
    }

    const dueInfo = todo.due_date && window.DateService
      ? window.DateService.getDueInfo(todo.due_date, todo.done, todo.due_time)
      : { state: "none", label: "", dateLabel: "", time: null, fullLabel: "" };

    let dueBadgeHtml = "";
    if (dueInfo.state !== "none") {
      if (hideDueDate) {
        if (dueInfo.time) {
          dueBadgeHtml = `<button class="todo-due-pill is-time-only state-${dueInfo.state}" type="button" title="${window.TagService.escapeHtml(dueInfo.fullLabel)} • клик для изменения">${ICONS.clockMini}<span>${window.TagService.escapeHtml(dueInfo.time)}</span></button>`;
        }
      } else {
        dueBadgeHtml = `<button class="todo-due-pill state-${dueInfo.state}" type="button" title="${window.TagService.escapeHtml(dueInfo.fullLabel)} • клик для изменения">${ICONS.calendarMini}<span>${window.TagService.escapeHtml(dueInfo.label)}</span></button>`;
      }
    }

    // Заметка на карточке: клик прямо по тексту открывает компактный инлайн-редактор на месте
    let noteBlockHtml = "";
    if (isEditingNote) {
      noteBlockHtml = `
        <div class="todo-note-editor todo-note-editor-calm">
          <textarea class="todo-note-textarea" placeholder="Добавьте заметку…" maxlength="2000">${window.TagService.escapeHtml(todo.notes || "")}</textarea>
          <div class="todo-note-editor-bar">
            <span class="todo-note-hint desktop-only">Ctrl + Enter — сохранить · клик мимо — автосохранение</span>
            <div class="todo-note-editor-btns">
              <button class="todo-note-cancel" type="button">Отмена</button>
              <button class="todo-note-save" type="button">Готово</button>
            </div>
          </div>
        </div>
      `;
    } else if (hasNotes) {
      noteBlockHtml = `<div class="todo-note-preview" title="Нажмите, чтобы быстро дописать заметку">${window.TagService.escapeHtml(todo.notes.trim().replace(/\s*\n+\s*/g, " · "))}</div>`;
    }

    const isEmptyChips = k.tagsCount === 0 && !dueBadgeHtml;
    const chipsRowHtml = `
      <div class="todo-chips-row">
        <div class="todo-tags-row">${k.tagsRowHtml}</div>
        ${dueBadgeHtml}
      </div>
    `;

    // Настраиваемые быстрые кнопки (с разделителем перед удалением)
    const primaryActions = [];
    if (actCfg.tag) {
      primaryActions.push(`
        <button class="todo-act-btn tag-act-btn ${k.tagsCount > 0 ? "has-tags" : ""}" title="${k.tagsCount > 0 ? "Изменить теги" : "Добавить тег"}" type="button" aria-label="Теги">
          ${ICONS.tag}
        </button>
      `);
    }
    if (actCfg.priority) {
      primaryActions.push(`
        <button class="todo-act-btn priority-btn ${prioVal ? `has-priority tone-${prioInfo.tone}` : ""}" title="${prioVal ? `Приоритет: ${prioInfo.label} (${prioInfo.code})` : "Указать приоритет"}" type="button" aria-label="Приоритет">
          ${prioVal ? ICONS.flagFilled : ICONS.flag}
        </button>
      `);
    }
    if (actCfg.due) {
      primaryActions.push(`
        <button class="todo-act-btn due-btn ${todo.due_date ? "has-due" : ""}" title="${todo.due_date ? "Изменить срок" : "Указать срок"}" type="button" aria-label="Срок">
          ${ICONS.calendar}
        </button>
      `);
    }
    if (actCfg.note) {
      primaryActions.push(`
        <button class="todo-act-btn note-btn ${hasNotes ? "has-note" : ""} ${isEditingNote ? "is-open" : ""}" title="${hasNotes ? "Редактировать заметку" : "Добавить заметку"}" type="button" aria-label="Заметка">
          ${ICONS.note}
        </button>
      `);
    }
    // Кнопки «Закреп», «Настройка задачи» и «Удалить» всегда доступны на карточке
    primaryActions.push(`
      <button class="todo-act-btn pin-btn ${todo.pinned ? "active" : ""}" title="${todo.pinned ? "Открепить" : "Закрепить наверху"}" type="button" aria-label="${todo.pinned ? "Открепить" : "Закрепить"}">
        ${ICONS.pin}
      </button>
    `);
    primaryActions.push(`
      <button class="todo-act-btn settings-btn" title="Настройка задачи" type="button" aria-label="Настройка задачи">
        ${ICONS.settings}
      </button>
    `);

    const deleteActionHtml = `
      <span class="todo-actions-sep" aria-hidden="true"></span>
      <button class="todo-act-btn del-btn" title="Удалить задачу" type="button" aria-label="Удалить задачу">
        ${ICONS.del}
      </button>
    `;

    const isTitleExpanded = expandedTitles.has(todo.id);
    const headRowHtml = isEditingTitle
      ? `
        <div class="todo-head-row is-title-editing">
          <div class="todo-inline-edit">
            <textarea class="todo-inline-input" rows="1" maxlength="600" aria-label="Редактировать название задачи">${window.TagService.escapeHtml(todo.text)}</textarea>
            <div class="todo-inline-edit-btns">
              <button class="todo-inline-save" type="button" title="Сохранить (Enter)">${ICONS.save}</button>
              <button class="todo-inline-cancel" type="button" title="Отмена (Esc)">${ICONS.del}</button>
            </div>
          </div>
        </div>
      `
      : `
        <div class="todo-head-row">
          <div class="todo-title-wrap ${isTitleExpanded ? "is-expanded" : ""}">
            <div class="todo-title-row">
              ${todo.pinned ? `<span class="todo-pin-badge" title="Закреплено">${ICONS.pin}</span>` : ""}
              <span class="todo-text" title="Нажмите, чтобы быстро изменить название"><span class="todo-text-inner">${window.TagService.escapeHtml(todo.text)}</span></span>
            </div>
            <button class="todo-expand-btn ${isTitleExpanded ? "" : "hidden"}" type="button">${isTitleExpanded ? "Свернуть" : "Показать полностью"}</button>
          </div>
        </div>
      `;

    li.innerHTML = `
      <button class="check-btn" title="${todo.done ? "Вернуть в активные" : "Отметить выполненным"}" type="button">
        ${ICONS.check}
      </button>
      <div class="todo-body">
        ${headRowHtml}
        ${noteBlockHtml}
        <div class="todo-footer-row ${isEmptyChips ? "is-empty-tags" : ""}">
          ${chipsRowHtml}
          <div class="todo-actions">
            ${primaryActions.join("")}
            ${deleteActionHtml}
          </div>
        </div>
      </div>
    `;

    li.querySelector(".check-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      ctx.onToggleDone(todo);
    });
    li.querySelector(".tag-act-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.TagUI?.openPopover({ mode: "todo", todoId: todo.id, anchorEl: e.currentTarget });
    });
    li.querySelector(".pin-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      ctx.onTogglePin(todo);
    });
    li.querySelector(".priority-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.PriorityUI?.openPopover({ mode: "todo", todoId: todo.id, anchorEl: e.currentTarget });
    });
    li.querySelector(".due-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.PriorityUI?.closePopover();
      window.DatePickerUI?.openPopover({ mode: "todo", todoId: todo.id, anchorEl: e.currentTarget });
    });
    li.querySelector(".note-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      startInlineNoteEdit(todo.id);
    });
    li.querySelector(".settings-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (editingTitleId) commitActiveTitleIfOpen();
      if (editingNoteId) commitActiveNoteIfOpen();
      ctx.onOpenTaskModal?.(todo.id, { focusNote: false });
    });
    li.querySelector(".del-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      requestSoftDelete(li, todo);
    });

    li.querySelector(".todo-due-pill")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.PriorityUI?.closePopover();
      window.DatePickerUI?.openPopover({ mode: "todo", todoId: todo.id, anchorEl: e.currentTarget });
    });

    // Клик по тексту названия на ПК (или двойной тап на тач-экране) — редактирует название прямо на месте
    li.querySelector(".todo-text")?.addEventListener("click", (e) => {
      if (window.BoardUI?.wasRecentlyDragged?.()) return;
      const sel = window.getSelection?.();
      if (sel && sel.toString().trim().length > 0) return;

      const isTouchLike = document.body.classList.contains("device-mobile") ||
        window.matchMedia?.("(pointer: coarse)")?.matches;

      if (isTouchLike) {
        const now = Date.now();
        if (lastTitleTap.id === todo.id && now - lastTitleTap.time <= 360) {
          lastTitleTap = { id: null, time: 0 };
          e.stopPropagation();
          startInlineTitleEdit(todo.id);
        } else {
          lastTitleTap = { id: todo.id, time: now };
        }
        return;
      }

      e.stopPropagation();
      startInlineTitleEdit(todo.id);
    });

    li.querySelector(".todo-expand-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (expandedTitles.has(todo.id)) {
        expandedTitles.delete(todo.id);
      } else {
        expandedTitles.add(todo.id);
      }
      ctx?.onRequestRender();
    });

    // Клик прямо по тексту заметки — открывает инлайн-редактирование на месте (без полной модалки)
    li.querySelector(".todo-note-preview")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (window.BoardUI?.wasRecentlyDragged?.()) return;
      startInlineNoteEdit(todo.id);
    });

    if (isEditingTitle) {
      const inputEl = li.querySelector(".todo-inline-input");
      let committed = false;

      const finishTitle = (save) => {
        if (committed) return;
        committed = true;
        if (save) {
          saveInlineTitle(todo, inputEl.value);
        } else {
          editingTitleId = null;
          ctx.onRequestRender();
        }
      };

      requestAnimationFrame(() => autoResizeTitleInput(inputEl));
      inputEl.addEventListener("click", (e) => e.stopPropagation());
      inputEl.addEventListener("input", () => {
        if (/[\r\n]/.test(inputEl.value)) {
          const pos = inputEl.selectionStart || 0;
          inputEl.value = inputEl.value.replace(/\r?\n+/g, " ");
          const nextPos = Math.min(pos, inputEl.value.length);
          try { inputEl.setSelectionRange(nextPos, nextPos); } catch (_) {}
        }
        autoResizeTitleInput(inputEl);
      });
      inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.shiftKey) {
          e.preventDefault();
          finishTitle(true);
          startInlineNoteEdit(todo.id);
        } else if (e.key === "Enter") {
          e.preventDefault();
          finishTitle(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finishTitle(false);
        }
      });
      li.querySelector(".todo-inline-save")?.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        finishTitle(true);
      });
      li.querySelector(".todo-inline-cancel")?.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        finishTitle(false);
      });
      inputEl.addEventListener("blur", () => finishTitle(true));
    }

    if (isEditingNote) {
      const area = li.querySelector(".todo-note-textarea");
      requestAnimationFrame(() => autoResizeNoteArea(area));
      area.addEventListener("click", (e) => e.stopPropagation());
      area.addEventListener("input", () => autoResizeNoteArea(area));
      area.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          saveInlineNote(todo, area.value);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          editingNoteId = null;
          ctx.onRequestRender();
        }
      });

      li.querySelector(".todo-note-save")?.addEventListener("click", (e) => {
        e.stopPropagation();
        saveInlineNote(todo, area.value);
      });
      li.querySelector(".todo-note-cancel")?.addEventListener("click", (e) => {
        e.stopPropagation();
        editingNoteId = null;
        ctx.onRequestRender();
      });
    }

    // Клик по пустой области карточки (мимо текста, заметки, кнопок и тегов) — открывает «Настройку задачи»
    li.addEventListener("click", (e) => {
      if (isEditingTitle || isEditingNote) return;
      if (e.target.closest("button, a, input, textarea, .todo-note-editor, .todo-inline-edit")) return;
      if (window.BoardUI?.wasRecentlyDragged?.()) return;
      const sel = window.getSelection?.();
      if (sel && sel.toString().trim().length > 0) return;
      if (editingNoteId) commitActiveNoteIfOpen();
      ctx.onOpenTaskModal?.(todo.id, { focusNote: false });
    });

    const tagsRow = li.querySelector(".todo-tags-row");
    if (tagsRow) {
      bindTagRowHandlers(tagsRow, todo.id);
    }

    return li;
  }

  // ==========================================
  // ВЕРТИКАЛЬНЫЕ ДНЕВНЫЕ СЕКЦИИ (ВО ВСЕХ СПИСКАХ)
  // ==========================================
  function promotePinnedFirst(items) {
    if (items.length <= 1) return items;
    const pinned = [];
    const rest = [];
    items.forEach((t) => (t.pinned ? pinned : rest).push(t));
    return pinned.length ? [...pinned, ...rest] : items;
  }

  function buildDaySections(todosList, groupMode, sortBy, softDoneIds = null) {
    const DS = window.DateService;
    if (!DS || !groupMode || groupMode === "none") {
      return null;
    }

    const rawPinMode = window.UserPrefs?.get?.("pinPlacement");
    const pinPlacement = (rawPinMode === "top" || rawPinMode === "per-day" || rawPinMode === "shelf") ? rawPinMode : "shelf";
    const isSoftDone = (t) => Boolean(softDoneIds && softDoneIds.has(t.id));
    const isEffectivelyDone = (t) => Boolean(t.done) && !isSoftDone(t);
    const isTodoOverdue = (t) => !isEffectivelyDone(t) && Boolean(t.due_date && DS.isOverdue(t.due_date, t.due_time));

    const todayKey = DS.todayKey();
    const sections = [];
    const bucketMap = new Map();

    const getBucket = (key, meta) => {
      if (!bucketMap.has(key)) {
        const entry = { key, ...meta, items: [] };
        bucketMap.set(key, entry);
        sections.push(entry);
      }
      return bucketMap.get(key);
    };

    if (groupMode === "today") {
      const overdue = [];
      const todayItems = [];
      todosList.forEach((t) => {
        if (isTodoOverdue(t)) overdue.push(t);
        else todayItems.push(t);
      });

      if (overdue.length) {
        getBucket("overdue", { label: "Просрочено", sub: "", tone: "overdue", hideDueDate: false }).items.push(...promotePinnedFirst(overdue));
      }
      if (todayItems.length) {
        const info = DS.formatDaySectionLabel(todayKey);
        getBucket(`due:${todayKey}`, { ...info, hideDueDate: true }).items.push(...promotePinnedFirst(todayItems));
      }
      return sections;
    }

    if (groupMode === "upcoming" || groupMode === "due") {
      const pinned = [];
      const overdue = [];
      const byDue = new Map();
      const undated = [];
      const doneItems = [];

      todosList.forEach((t) => {
        if (groupMode === "due" && isEffectivelyDone(t)) {
          doneItems.push(t);
          return;
        }
        if (groupMode === "due" && pinPlacement === "top" && t.pinned && !t.due_date) {
          pinned.push(t);
          return;
        }
        if (!t.due_date) {
          undated.push(t);
          return;
        }
        if (isTodoOverdue(t)) {
          overdue.push(t);
          return;
        }
        if (!byDue.has(t.due_date)) byDue.set(t.due_date, []);
        byDue.get(t.due_date).push(t);
      });

      if (pinned.length) {
        getBucket("pinned", { label: "Закреплено", sub: "", tone: "pinned", hideDueDate: false }).items.push(...pinned);
      }
      if (overdue.length) {
        getBucket("overdue", { label: "Просрочено", sub: "", tone: "overdue", hideDueDate: false }).items.push(...promotePinnedFirst(overdue));
      }

      const sortedKeys = Array.from(byDue.keys()).sort();
      sortedKeys.forEach((dateKey) => {
        const info = DS.formatDaySectionLabel(dateKey);
        getBucket(`due:${dateKey}`, { ...info, hideDueDate: true }).items.push(...promotePinnedFirst(byDue.get(dateKey)));
      });

      if (undated.length) {
        getBucket("undated", { label: "Без срока", sub: "", tone: "muted", hideDueDate: false }).items.push(...promotePinnedFirst(undated));
      }
      if (doneItems.length) {
        getBucket("done-tail", { label: "Выполнено", sub: "", tone: "done", hideDueDate: false }).items.push(...doneItems);
      }
      return sections;
    }

    if (groupMode === "done") {
      const byDay = new Map();
      todosList.forEach((t) => {
        const key = DS.isoToDateKey(t.done_at || t.updated_at || t.created_at) || todayKey;
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key).push(t);
      });
      const dayKeys = Array.from(byDay.keys()).sort((a, b) => (sortBy === "oldest" ? (a < b ? -1 : 1) : (a > b ? -1 : 1)));
      dayKeys.forEach((key) => {
        const info = DS.formatDaySectionLabel(key);
        getBucket(`done:${key}`, { ...info, hideDueDate: false }).items.push(...byDay.get(key));
      });
      return sections;
    }

    // groupMode === "created" (Активные и Все задачи)
    const pinned = [];
    const byCreated = new Map();
    const doneTail = [];

    todosList.forEach((t) => {
      if (isEffectivelyDone(t)) {
        doneTail.push(t);
        return;
      }
      if (t.pinned && pinPlacement === "top") {
        pinned.push(t);
        return;
      }
      const key = DS.isoToDateKey(t.created_at) || todayKey;
      if (!byCreated.has(key)) byCreated.set(key, []);
      byCreated.get(key).push(t);
    });

    if (pinned.length) {
      getBucket("pinned", { label: "Закреплено", sub: "", tone: "pinned", hideDueDate: false }).items.push(...pinned);
    }

    const dayKeys = Array.from(byCreated.keys()).sort((a, b) => (sortBy === "oldest" ? (a < b ? -1 : 1) : (a > b ? -1 : 1)));
    dayKeys.forEach((key) => {
      const info = DS.formatDaySectionLabel(key);
      getBucket(`created:${key}`, { ...info, hideDueDate: false }).items.push(...promotePinnedFirst(byCreated.get(key)));
    });

    if (doneTail.length) {
      const doneByDay = new Map();
      doneTail.forEach((t) => {
        const key = DS.isoToDateKey(t.done_at || t.updated_at || t.created_at) || todayKey;
        if (!doneByDay.has(key)) doneByDay.set(key, []);
        doneByDay.get(key).push(t);
      });
      const doneKeys = Array.from(doneByDay.keys()).sort((a, b) => (sortBy === "oldest" ? (a < b ? -1 : 1) : (a > b ? -1 : 1)));
      doneKeys.forEach((key) => {
        const info = DS.formatDaySectionLabel(key);
        const label = doneKeys.length > 1 ? `Выполнено · ${info.label}` : "Выполнено";
        getBucket(`all-done:${key}`, { label, sub: doneKeys.length > 1 ? info.sub : "", tone: "done", hideDueDate: false }).items.push(...doneByDay.get(key));
      });
    }

    return sections;
  }

  const SHELF_ICONS = {
    chevron: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`,
    jump: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`,
    fullView: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/></svg>`,
    compactView: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="14" y2="17"/></svg>`
  };

  function togglePinnedCollapsed() {
    const next = !Boolean(window.UserPrefs?.get?.("pinnedShelfCollapsed"));
    window.UserPrefs?.set?.("pinnedShelfCollapsed", next);
    ctx?.onRequestRender();
  }

  function switchPinPlacement(nextMode) {
    if (ctx?.onPinPlacementChange) {
      ctx.onPinPlacementChange(nextMode);
    } else {
      window.UserPrefs?.set?.("pinPlacement", nextMode);
      ctx?.onRequestRender();
    }
  }

  function updateDayGroupHeader(groupEl, section) {
    const tone = section.tone || "default";
    const isPinnedTop = section.key === "pinned";
    const collapsed = isPinnedTop && Boolean(window.UserPrefs?.get?.("pinnedShelfCollapsed"));

    groupEl.className = [
      "day-timeline-group",
      `tone-${tone}`,
      isPinnedTop ? "is-pinned-top-group" : "",
      collapsed ? "is-collapsed" : ""
    ].filter(Boolean).join(" ");
    groupEl.dataset.groupKey = section.key;

    const headEl = groupEl.querySelector(":scope > .day-timeline-head");
    const branchEl = groupEl.querySelector(":scope > .day-timeline-branch");
    if (branchEl && isPinnedTop) {
      branchEl.classList.toggle("hidden", collapsed);
    }
    if (!headEl) return;

    const nodeHtml = tone === "pinned"
      ? `<span class="day-timeline-node is-pin" aria-hidden="true">${ICONS.pin}</span>`
      : `<span class="day-timeline-node" aria-hidden="true"></span>`;

    const headSig = `${tone}|${section.key}|${section.label}|${section.sub || ""}|${section.items.length}|${collapsed}`;
    if (headEl._headSig === headSig) return;
    headEl._headSig = headSig;

    if (isPinnedTop) {
      headEl.className = "day-timeline-head pinned-shelf-head-row";
      headEl.innerHTML = `
        <button class="pinned-head-trigger" type="button" aria-expanded="${String(!collapsed)}">
          <span class="day-timeline-dot-col">${nodeHtml}</span>
          <span class="day-timeline-title">${window.TagService.escapeHtml(section.label)}</span>
          <span class="pinned-shelf-count">${section.items.length}</span>
        </button>
        <div class="pinned-head-controls">
          <button class="pinned-mode-switch-btn" type="button" title="Переключить на компактную полку по дням">
            ${SHELF_ICONS.compactView}
            <span>Компактно</span>
          </button>
          <button class="pinned-collapse-btn" type="button" aria-expanded="${String(!collapsed)}">
            <span>${collapsed ? "Показать" : "Свернуть"}</span>
            <span class="pinned-shelf-chev">${SHELF_ICONS.chevron}</span>
          </button>
        </div>
      `;

      headEl.querySelector(".pinned-head-trigger")?.addEventListener("click", togglePinnedCollapsed);
      headEl.querySelector(".pinned-collapse-btn")?.addEventListener("click", togglePinnedCollapsed);
      headEl.querySelector(".pinned-mode-switch-btn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        switchPinPlacement("shelf");
      });
      return;
    }

    headEl.className = "day-timeline-head";
    headEl.innerHTML = `
      <span class="day-timeline-dot-col">${nodeHtml}</span>
      <span class="day-timeline-title">${window.TagService.escapeHtml(section.label)}</span>
      ${section.sub ? `<span class="day-timeline-sub">${window.TagService.escapeHtml(section.sub)}</span>` : ""}
      <span class="day-timeline-count">${section.items.length}</span>
    `;
  }

  function createDayGroupNode(section) {
    const li = document.createElement("li");
    li.className = `day-timeline-group tone-${section.tone || "default"}`;
    li.dataset.groupKey = section.key;

    const head = document.createElement("div");
    head.className = "day-timeline-head";
    const branch = document.createElement("ul");
    branch.className = "day-timeline-branch";

    li.appendChild(head);
    li.appendChild(branch);
    updateDayGroupHeader(li, section);
    return li;
  }

  let jumpHighlightTimer = null;

  function jumpToTodoCard(listEl, todoId) {
    if (!listEl || !todoId) return;
    const card = listEl.querySelector(`.todo-item[data-id="${CSS.escape(todoId)}"]`);
    if (!card) return;

    listEl.querySelectorAll(".todo-item.is-jump-highlight").forEach((el) => {
      el.classList.remove("is-jump-highlight");
    });

    card.scrollIntoView({ behavior: "smooth", block: "center" });
    void card.offsetWidth;
    card.classList.add("is-jump-highlight");

    if (jumpHighlightTimer) clearTimeout(jumpHighlightTimer);
    jumpHighlightTimer = setTimeout(() => {
      jumpHighlightTimer = null;
      card.classList.remove("is-jump-highlight");
    }, 1550);
  }

  function getShelfClusterLabel(sec) {
    if (!sec) return "";
    if (sec.key === "overdue" || sec.key === "undated") return sec.label;
    if (sec.sub) return `${sec.label} · ${sec.sub}`;
    return sec.label;
  }

  function collectShelfClusters(sections) {
    const clusters = [];
    (sections || []).forEach((sec) => {
      if (sec.key === "pinned" || sec.key === "done-tail" || String(sec.key).startsWith("all-done:")) {
        return;
      }
      const pinnedItems = sec.items.filter((t) => Boolean(t.pinned));
      if (!pinnedItems.length) return;
      clusters.push({
        key: sec.key,
        label: getShelfClusterLabel(sec),
        tone: sec.tone || "default",
        items: pinnedItems
      });
    });
    return clusters;
  }

  function createOrUpdatePinnedShelf(existingShelf, clusters, listEl) {
    const collapsed = Boolean(window.UserPrefs?.get?.("pinnedShelfCollapsed"));
    const totalCount = clusters.reduce((sum, c) => sum + c.items.length, 0);
    const sig = JSON.stringify([
      collapsed,
      clusters.map((c) => [
        c.key,
        c.label,
        c.tone,
        c.items.map((t) => [t.id, t.text, Boolean(t.done), t.priority ?? null])
      ])
    ]);

    if (existingShelf && existingShelf._shelfSig === sig) {
      return existingShelf;
    }

    const li = document.createElement("li");
    li.className = `day-timeline-group tone-pinned pinned-shelf-group ${collapsed ? "is-collapsed" : ""}`;
    li._shelfSig = sig;

    const clustersHtml = clusters.map((cluster) => {
      const cardsHtml = cluster.items.map((todo) => {
        const prio = window.PriorityService ? window.PriorityService.normalize(todo.priority) : null;
        const dotTone = todo.done ? "done" : (prio ? `p${prio}` : "pin");
        return `
          <div class="pinned-mini-card ${todo.done ? "is-done" : ""}" data-shelf-todo-id="${window.TagService.escapeHtml(todo.id)}" role="button" tabindex="0" title="Перейти к задаче в её дне">
            <span class="pinned-mini-dot tone-${dotTone}" aria-hidden="true"></span>
            <span class="pinned-mini-text">${window.TagService.escapeHtml(todo.text)}</span>
            <span class="pinned-mini-right">
              <button class="pinned-shelf-unpin" data-unpin-id="${window.TagService.escapeHtml(todo.id)}" type="button" title="Открепить задачу" aria-label="Открепить задачу">
                ${ICONS.del}
              </button>
              <span class="pinned-jump-hint" aria-hidden="true">Перейти</span>
              <span class="pinned-shelf-arrow" aria-hidden="true">${SHELF_ICONS.jump}</span>
            </span>
          </div>
        `;
      }).join("");

      return `
        <div class="pinned-day-cluster">
          <div class="pinned-day-subhead tone-${cluster.tone}">
            <span class="pinned-day-dot" aria-hidden="true"></span>
            <span>${window.TagService.escapeHtml(cluster.label)}</span>
          </div>
          <div class="pinned-day-cards">
            ${cardsHtml}
          </div>
        </div>
      `;
    }).join("");

    li.innerHTML = `
      <div class="day-timeline-head pinned-shelf-head-row">
        <button class="pinned-head-trigger" type="button" aria-expanded="${String(!collapsed)}">
          <span class="day-timeline-dot-col">
            <span class="day-timeline-node is-pin" aria-hidden="true">${ICONS.pin}</span>
          </span>
          <span class="day-timeline-title">Закреплено</span>
          <span class="pinned-shelf-count">${totalCount}</span>
        </button>
        <div class="pinned-head-controls">
          <button class="pinned-mode-switch-btn" type="button" title="Показать закреплённые полными карточками сверху">
            ${SHELF_ICONS.fullView}
            <span>Полный вид</span>
          </button>
          <button class="pinned-collapse-btn" type="button" aria-expanded="${String(!collapsed)}">
            <span>${collapsed ? "Показать" : "Свернуть"}</span>
            <span class="pinned-shelf-chev">${SHELF_ICONS.chevron}</span>
          </button>
        </div>
      </div>
      <div class="day-timeline-branch pinned-shelf-branch ${collapsed ? "hidden" : ""}">
        ${clustersHtml}
      </div>
    `;

    li.querySelector(".pinned-head-trigger")?.addEventListener("click", togglePinnedCollapsed);
    li.querySelector(".pinned-collapse-btn")?.addEventListener("click", togglePinnedCollapsed);
    li.querySelector(".pinned-mode-switch-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      switchPinPlacement("top");
    });

    li.querySelectorAll(".pinned-mini-card").forEach((row) => {
      const todoId = row.dataset.shelfTodoId;
      row.addEventListener("click", (e) => {
        if (e.target.closest(".pinned-shelf-unpin")) return;
        jumpToTodoCard(listEl, todoId);
      });
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          jumpToTodoCard(listEl, todoId);
        }
      });
    });

    li.querySelectorAll(".pinned-shelf-unpin").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const todo = ctx?.getTodos().find((t) => t.id === btn.dataset.unpinId);
        if (todo) ctx?.onTogglePin?.(todo);
      });
    });

    return li;
  }

  function syncList(listEl, shownTodos, validIdSet, loadMoreNode = null, options = {}) {
    listEl.classList.remove("is-empty");

    // Собираем существующие карточки, ветки дней и верхнюю полку закреплённых
    const existingCardMap = new Map();
    const existingGroupMap = new Map();
    let existingShelf = null;

    listEl.querySelectorAll(".todo-item[data-id]").forEach((card) => {
      existingCardMap.set(card.dataset.id, card);
    });

    Array.from(listEl.children).forEach((child) => {
      if (child.classList.contains("pinned-shelf-group")) {
        existingShelf = child;
      } else if (child.classList.contains("day-timeline-group") && child.dataset.groupKey) {
        existingGroupMap.set(child.dataset.groupKey, child);
      } else if (!child.classList.contains("todo-item")) {
        child.remove();
      }
    });

    const resolveCardNode = (todo, hideDueDate) => {
      const keys = computeCardKeys(todo, validIdSet, hideDueDate);
      const existing = existingCardMap.get(todo.id);

      if (existing) {
        existingCardMap.delete(todo.id);
        if (existing._fullKey === keys.fullKey) {
          return existing;
        }
        const fresh = createCard(todo, validIdSet, keys, { hideDueDate });
        existing.replaceWith(fresh);
        return fresh;
      }

      return createCard(todo, validIdSet, keys, { hideDueDate });
    };

    const sections = buildDaySections(
      shownTodos,
      options.groupMode || "none",
      options.sortBy || "default",
      options.softDoneIds || null
    );

    const hasSections = Boolean(sections && sections.length > 0);
    listEl.classList.toggle("is-timeline-grouped", hasSections);

    const desiredTopNodes = [];

    if (hasSections) {
      const rawPinMode = window.UserPrefs?.get?.("pinPlacement");
      const pinPlacement = (rawPinMode === "top" || rawPinMode === "per-day" || rawPinMode === "shelf") ? rawPinMode : "shelf";
      if (pinPlacement === "shelf" && options.groupMode !== "done") {
        const shelfClusters = collectShelfClusters(sections);
        if (shelfClusters.length > 0) {
          const shelfNode = createOrUpdatePinnedShelf(existingShelf, shelfClusters, listEl);
          if (existingShelf && existingShelf !== shelfNode) existingShelf.remove();
          existingShelf = null;
          desiredTopNodes.push(shelfNode);
        }
      }

      const buildPinnedTopBranchNodes = (sec) => {
        const DS = window.DateService;
        if (!DS || !sec.items.length) {
          return sec.items.map((todo) => resolveCardNode(todo, Boolean(sec.hideDueDate)));
        }
        const todayKey = DS.todayKey();
        const isDueGroup = options.groupMode === "due" || options.groupMode === "upcoming";
        const clusters = [];
        const clusterMap = new Map();

        sec.items.forEach((todo) => {
          let dayKey = "";
          let label = "";
          let tone = "default";

          if (isDueGroup) {
            if (todo.due_date) {
              dayKey = `due:${todo.due_date}`;
              const info = DS.formatDaySectionLabel(todo.due_date);
              label = info.sub ? `${info.label} · ${info.sub}` : info.label;
              tone = info.tone || "default";
            } else {
              dayKey = "undated";
              label = "Без срока";
              tone = "muted";
            }
          } else {
            const cKey = DS.isoToDateKey(todo.created_at) || todayKey;
            dayKey = `created:${cKey}`;
            const info = DS.formatDaySectionLabel(cKey);
            label = info.sub ? `${info.label} · ${info.sub}` : info.label;
            tone = info.tone || "default";
          }

          if (!clusterMap.has(dayKey)) {
            const entry = { key: dayKey, label, tone, items: [] };
            clusterMap.set(dayKey, entry);
            clusters.push(entry);
          }
          clusterMap.get(dayKey).items.push(todo);
        });

        // Сортируем кластеры по дате создания в соответствии с текущим порядком, чтобы дни шли стройно
        if (!isDueGroup) {
          const isOldest = options.sortBy === "oldest";
          clusters.sort((a, b) => (isOldest ? (a.key < b.key ? -1 : 1) : (a.key > b.key ? -1 : 1)));
        }

        const nodes = [];
        clusters.forEach((cluster, cIdx) => {
          const subLi = document.createElement("li");
          subLi.className = `pinned-day-subhead-item ${cIdx > 0 ? "has-top-gap" : ""}`;
          subLi.innerHTML = `
            <div class="pinned-day-subhead tone-${cluster.tone}">
              <span class="pinned-day-dot" aria-hidden="true"></span>
              <span>${window.TagService.escapeHtml(cluster.label)}</span>
            </div>
          `;
          nodes.push(subLi);
          cluster.items.forEach((todo) => {
            nodes.push(resolveCardNode(todo, Boolean(sec.hideDueDate)));
          });
        });
        return nodes;
      };

      sections.forEach((sec) => {
        let groupEl = existingGroupMap.get(sec.key);
        if (groupEl) {
          existingGroupMap.delete(sec.key);
          updateDayGroupHeader(groupEl, sec);
        } else {
          groupEl = createDayGroupNode(sec);
        }

        const branchEl = groupEl.querySelector(":scope > .day-timeline-branch");
        const branchNodes = sec.key === "pinned"
          ? buildPinnedTopBranchNodes(sec)
          : sec.items.map((todo) => resolveCardNode(todo, Boolean(sec.hideDueDate)));

        // Выравниваем карточки (и подзаголовки дней в Полном виде закрепа) внутри ветки
        branchNodes.forEach((node, idx) => {
          const cur = branchEl.children[idx];
          if (cur !== node) {
            branchEl.insertBefore(node, cur || null);
          }
        });
        while (branchEl.children.length > branchNodes.length) {
          branchEl.lastElementChild.remove();
        }

        desiredTopNodes.push(groupEl);
      });
    } else {
      const hideDueDate = Boolean(options.hideDueDate);
      shownTodos.forEach((todo) => {
        desiredTopNodes.push(resolveCardNode(todo, hideDueDate));
      });
    }

    // Удаляем ушедшую полку, группы и карточки
    if (existingShelf) existingShelf.remove();
    existingGroupMap.forEach((staleGroup) => staleGroup.remove());
    existingCardMap.forEach((staleCard) => staleCard.remove());

    desiredTopNodes.forEach((node, index) => {
      const currentAtPos = listEl.children[index];
      if (currentAtPos !== node) {
        listEl.insertBefore(node, currentAtPos || null);
      }
    });

    while (listEl.children.length > desiredTopNodes.length) {
      listEl.lastElementChild.remove();
    }

    if (loadMoreNode) {
      listEl.appendChild(loadMoreNode);
    }

    scheduleTitleClampSync(listEl);
  }

  let clampRaf = 0;
  function syncTitleClamps(scopeEl = document) {
    scopeEl.querySelectorAll(".todo-item").forEach((card) => {
      const wrap = card.querySelector(".todo-title-wrap");
      const textEl = wrap?.querySelector(".todo-text-inner") || wrap?.querySelector(".todo-text");
      const btn = wrap?.querySelector(".todo-expand-btn");
      if (!wrap || !textEl || !btn) return;
      if (wrap.classList.contains("is-expanded")) {
        btn.textContent = "Свернуть";
        btn.classList.remove("hidden");
        return;
      }
      const isOverflowing = textEl.scrollHeight > textEl.clientHeight + 2;
      btn.textContent = "Показать полностью";
      btn.classList.toggle("hidden", !isOverflowing);
    });
  }

  function scheduleTitleClampSync(scopeEl = document) {
    if (clampRaf) cancelAnimationFrame(clampRaf);
    clampRaf = requestAnimationFrame(() => {
      clampRaf = 0;
      syncTitleClamps(scopeEl);
    });
  }

  function syncScrollShadow() {
    if (!els.scrollArea || !els.topFixed) return;
    els.topFixed.classList.toggle("is-scrolled", els.scrollArea.scrollTop > 4);
  }

  function init(context) {
    ctx = context;
    cacheElements();

    els.undoBtn?.addEventListener("click", undoDelete);
    els.undoClose?.addEventListener("click", () => {
      if (activeUndo) flushPendingDelete();
      else hideUndoToast();
    });
    els.scrollArea?.addEventListener("scroll", syncScrollShadow, { passive: true });

    // Автосохранение инлайн-заметки при клике вне её редактора
    document.addEventListener("pointerdown", (e) => {
      if (!editingNoteId) return;
      const activeCard = document.querySelector(`.todo-item[data-id="${CSS.escape(editingNoteId)}"]`);
      if (!activeCard) {
        editingNoteId = null;
        return;
      }
      const editorEl = activeCard.querySelector(".todo-note-editor");
      const noteBtn = activeCard.querySelector(".note-btn");
      if (editorEl?.contains(e.target) || noteBtn?.contains(e.target)) {
        return;
      }
      commitActiveNoteIfOpen();
    });

    let clampResizeTimer = null;
    window.addEventListener("resize", () => {
      if (clampResizeTimer) clearTimeout(clampResizeTimer);
      clampResizeTimer = setTimeout(() => syncTitleClamps(document), 150);
    });

    window.addEventListener("pagehide", flushPendingDelete);
  }

  return {
    init,
    createCard,
    syncList,
    requestSoftDeleteById,
    hasPendingDelete,
    undoDelete,
    showInfoToast,
    markJustCreated,
    getPendingDeleteIds,
    isEditing,
    cancelActiveEdit,
    flushPendingDelete,
    resetState,
    syncScrollShadow
  };
})();
