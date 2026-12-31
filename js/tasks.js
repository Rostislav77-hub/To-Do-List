// ==========================================
// МОДУЛЬ ЗАДАЧ (TaskService + TaskUI)
// Нормализация модели, компактные даты, inline-редактирование,
// заметки со ссылками, закрепление (Pin) и отмена удаления (Undo)
// ==========================================
window.TaskService = (() => {
  const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

  function escapeHtml(value) {
    return window.TagService.escapeHtml(value);
  }

  // Нормализация документа задачи (обратная совместимость + задел под будущие поля)
  function normalizeTodo(raw) {
    const tagIds = window.TagService.getTodoTagIds(raw);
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
      due_date: raw.due_date || null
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

    if (isSameDay(d, now)) {
      return `Сегодня, ${time}`;
    }
    if (isSameDay(d, yesterday)) {
      return `Вчера, ${time}`;
    }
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

  // Безопасный рендер заметок: экранирование + переносы строк + кликабельные ссылки
  function renderNotesHtml(notes) {
    const safe = escapeHtml(notes || "");
    const urlRegex = /(https?:\/\/[^\s<]+)/g;
    const withLinks = safe.replace(urlRegex, (rawUrl) => {
      // Отделяем завершающую пунктуацию от URL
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

  let ctx = null;
  const expandedNotes = new Set();
  const pendingDeleteIds = new Set();
  const justCreatedIds = new Set();

  let editingTitleId = null;
  let editingNoteId = null;
  let lastTextTap = { id: null, time: 0 };
  let activeUndo = null; // { id, text, timer }

  const els = {};

  const ICONS = {
    check: `<svg width="10" height="8" viewBox="0 0 11 9" fill="none"><path d="M1 4l3.5 3.5L10 1" stroke="#0f0e17" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    created: `<svg width="11" height="11" viewBox="0 0 11 11" fill="none"><circle cx="5.5" cy="5.5" r="4.5" stroke="currentColor" stroke-width="1.2"/><path d="M5.5 3v2.5l1.5 1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
    done: `<svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M1.5 6l3 3 5-5.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    flag: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4"/></svg>`,
    tag: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M9 2H3a1 1 0 00-1 1v6l6 6 6-6-5-7z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5.5" cy="6.5" r="1" fill="currentColor"/></svg>`,
    calendarOff: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2.5"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9.5" y1="13.5" x2="14.5" y2="18.5"/><line x1="14.5" y1="13.5" x2="9.5" y2="18.5"/></svg>`,
    flagFilled: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4" fill="currentColor" fill-opacity="0.28"/></svg>`,
    pin: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/></svg>`,
    note: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
    noteMini: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
    edit: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
    del: `<svg width="14" height="14" viewBox="0 0 15 15" fill="none"><path d="M2.5 2.5l10 10M12.5 2.5l-10 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    save: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3.5 3.5L13 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    calendar: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    calendarMini: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`
  };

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

  function isEditing() {
    return editingTitleId !== null || editingNoteId !== null;
  }

  function cancelActiveEdit() {
    if (!isEditing()) return false;
    editingTitleId = null;
    editingNoteId = null;
    ctx?.onRequestRender();
    return true;
  }

  function resetState() {
    flushPendingDelete();
    expandedNotes.clear();
    justCreatedIds.clear();
    editingTitleId = null;
    editingNoteId = null;
  }

  // ==========================================
  // UNDO-УДАЛЕНИЕ (5 СЕКУНД НА ОТМЕНУ)
  // ==========================================
  function hideUndoToast() {
    els.undoToast?.classList.add("hidden");
  }

  function showUndoToast(todoText) {
    if (!els.undoToast) return;
    const shortTitle = todoText.length > 34 ? todoText.slice(0, 32) + "…" : todoText;
    if (els.undoText) {
      els.undoText.textContent = `Удалено: «${shortTitle}»`;
    }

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
    if (!activeUndo) return;
    const { id, timer } = activeUndo;
    clearTimeout(timer);
    activeUndo = null;
    pendingDeleteIds.delete(id);
    hideUndoToast();
    ctx?.onRequestRender();
  }

  function requestSoftDelete(li, todo) {
    if (activeUndo && activeUndo.id !== todo.id) {
      flushPendingDelete();
    }

    if (editingTitleId === todo.id) editingTitleId = null;
    if (editingNoteId === todo.id) editingNoteId = null;
    expandedNotes.delete(todo.id);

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

  // ==========================================
  // INLINE-РЕДАКТИРОВАНИЕ И ЗАМЕТКИ
  // ==========================================
  function commitActiveNoteIfOpen() {
    if (!editingNoteId) return;
    const targetId = editingNoteId;
    const todo = ctx?.getTodos().find((t) => t.id === targetId);
    const area = document.querySelector(`.todo-item[data-id="${CSS.escape(targetId)}"] .todo-note-textarea`);
    if (todo && area) {
      saveNoteEdit(todo, area.value);
    } else {
      editingNoteId = null;
      ctx?.onRequestRender();
    }
  }

  function autoResizeTitleInput(el) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(180, Math.max(36, el.scrollHeight)) + "px";
  }

  function focusTitleInput(todoId) {
    const inputEl = document.querySelector(`.todo-item[data-id="${CSS.escape(todoId)}"] .todo-inline-input`);
    if (!inputEl) return null;
    autoResizeTitleInput(inputEl);
    inputEl.focus();
    const end = inputEl.value.length;
    try {
      inputEl.setSelectionRange(end, end);
    } catch (_) {
      // ignore selection errors on older browsers
    }
    inputEl.scrollTop = inputEl.scrollHeight;
    return inputEl;
  }

  function startTitleEdit(todoId) {
    if (editingTitleId === todoId) return;
    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    if (editingNoteId) commitActiveNoteIfOpen();
    editingTitleId = todoId;
    ctx?.onRequestRender();

    // Синхронный фокус внутри жеста пользователя — чтобы на iOS сразу поднималась клавиатура
    const el = focusTitleInput(todoId);
    requestAnimationFrame(() => {
      const target = el && el.isConnected
        ? el
        : document.querySelector(`.todo-item[data-id="${CSS.escape(todoId)}"] .todo-inline-input`);
      if (target) {
        autoResizeTitleInput(target);
        target.scrollTop = target.scrollHeight;
      }
    });
  }

  async function saveTitleEdit(todo, newValue) {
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

  function startNoteEdit(todoId) {
    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    // Повторное нажатие на иконку заметки закрывает и автосохраняет редактор
    if (editingNoteId === todoId) {
      commitActiveNoteIfOpen();
      return;
    }
    if (editingNoteId && editingNoteId !== todoId) {
      commitActiveNoteIfOpen();
    }
    editingTitleId = null;
    editingNoteId = todoId;
    expandedNotes.add(todoId);
    ctx?.onRequestRender();

    const area = document.querySelector(`.todo-item[data-id="${CSS.escape(todoId)}"] .todo-note-textarea`);
    if (area) {
      autoResizeTextarea(area);
      area.focus();
      try {
        area.setSelectionRange(area.value.length, area.value.length);
      } catch (_) {}
    }
    requestAnimationFrame(() => {
      const refreshed = document.querySelector(`.todo-item[data-id="${CSS.escape(todoId)}"] .todo-note-textarea`);
      if (refreshed) autoResizeTextarea(refreshed);
    });
  }

  async function saveNoteEdit(todo, newValue) {
    const cleaned = String(newValue || "").replace(/\s+$/, "");
    editingNoteId = null;
    if (cleaned) {
      expandedNotes.add(todo.id);
    } else {
      expandedNotes.delete(todo.id);
    }

    if (cleaned === (todo.notes || "")) {
      ctx?.onRequestRender();
      return;
    }
    await ctx?.onUpdateTodo(todo.id, {
      notes: cleaned,
      updated_at: new Date().toISOString()
    });
  }

  function toggleNoteExpand(todo) {
    if (!todo.notes) {
      startNoteEdit(todo.id);
      return;
    }
    if (expandedNotes.has(todo.id)) {
      expandedNotes.delete(todo.id);
    } else {
      expandedNotes.add(todo.id);
    }
    ctx?.onRequestRender();
  }

  function autoResizeTextarea(el) {
    el.style.height = "auto";
    el.style.height = Math.min(220, Math.max(72, el.scrollHeight)) + "px";
  }

  // ==========================================
  // РЕНДЕР И ТОЧЕЧНОЕ ОБНОВЛЕНИЕ КАРТОЧЕК (БЕЗ МЕРЦАНИЯ)
  // ==========================================
  function buildTagsRowHtml(todo, validIdSet) {
    const tags = ctx.getTags();
    const todoTagIds = window.TagService.getTodoTagIds(todo, validIdSet);
    const todoTags = todoTagIds.map((id) => tags.find((t) => t.id === id)).filter(Boolean);

    const pillsHtml = todoTags
      .map((tag) => window.TagService.renderPill(tag, { clickable: true, extraClass: "item-tag-pill" }))
      .join("");

    const addTagTriggerHtml = todoTags.length === 0
      ? `<button class="add-tag-to-item" type="button">+ тег</button>`
      : (todoTags.length < window.TagService.MAX_TAGS_PER_TODO
          ? `<button class="add-tag-to-item compact-plus" title="Добавить или изменить теги" type="button">+</button>`
          : "");

    return {
      html: `${pillsHtml}${addTagTriggerHtml}`,
      signature: todoTags.map((t) => `${t.id}:${t.name}:${t.color}:${t.icon}`).join("|")
    };
  }

  function bindTagRowHandlers(container, todoId) {
    container.querySelectorAll(".item-tag-pill, .add-tag-to-item").forEach((trigger) => {
      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        window.TagUI.openPopover({ mode: "todo", todoId, anchorEl: trigger });
      });
    });
  }

  function computeCardKeys(todo, validIdSet) {
    const { html: tagsRowHtml, signature: tagsSig } = buildTagsRowHtml(todo, validIdSet);
    const isEditingTitle = editingTitleId === todo.id;
    const isEditingNote = editingNoteId === todo.id;
    const hasNotes = Boolean(todo.notes && todo.notes.trim());
    const isNoteExpanded = hasNotes && expandedNotes.has(todo.id);

    const bodyKey = JSON.stringify([
      todo.text,
      todo.done,
      todo.done_at,
      todo.pinned,
      todo.priority ?? null,
      todo.notes || "",
      todo.due_date || null,
      todo.created_at,
      todo.updated_at || null,
      isEditingTitle,
      isEditingNote,
      isNoteExpanded
    ]);

    return {
      tagsRowHtml,
      tagsSig,
      bodyKey,
      fullKey: `${bodyKey}::${tagsSig}`
    };
  }

  function createCard(todo, validIdSet, keys = null) {
    const k = keys || computeCardKeys(todo, validIdSet);
    const li = document.createElement("li");
    const isEditingTitle = editingTitleId === todo.id;
    const isEditingNote = editingNoteId === todo.id;
    const hasNotes = Boolean(todo.notes && todo.notes.trim());
    const isNoteExpanded = hasNotes && expandedNotes.has(todo.id);
    const isNew = justCreatedIds.has(todo.id);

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
      isEditingTitle || isEditingNote ? "is-editing" : "",
      isNew ? "is-new" : ""
    ].filter(Boolean).join(" ");
    li.dataset.id = todo.id;
    li._bodyKey = k.bodyKey;
    li._tagsSig = k.tagsSig;
    li._fullKey = k.fullKey;

    if (isNew) {
      li.addEventListener("animationend", () => li.classList.remove("is-new"), { once: true });
    }

    const createdShort = window.TaskService.formatCompactDate(todo.created_at);
    const createdFull = window.TaskService.formatFullDate(todo.created_at);
    const updatedFull = todo.updated_at ? window.TaskService.formatFullDate(todo.updated_at) : "";
    const createdTooltip = updatedFull
      ? `Создано: ${createdFull} · Изменено: ${updatedFull}`
      : `Создано: ${createdFull}`;
    const doneDateHtml = todo.done_at
      ? `<span class="todo-date date-done" title="Выполнено: ${window.TagService.escapeHtml(window.TaskService.formatFullDate(todo.done_at))}">${ICONS.done} ${window.TagService.escapeHtml(window.TaskService.formatCompactDate(todo.done_at))}</span>`
      : "";

    const noteBadgeHtml = hasNotes && !isEditingNote
      ? `<button class="todo-note-badge ${isNoteExpanded ? "open" : ""}" type="button" title="${isNoteExpanded ? "Свернуть заметку" : "Показать заметку"}">${ICONS.noteMini}<span>Заметка</span></button>`
      : "";

    const dueInfo = todo.due_date && window.DateService
      ? window.DateService.getDueInfo(todo.due_date, todo.done)
      : { state: "none", label: "", fullLabel: "" };
    const dueBadgeHtml = dueInfo.state !== "none"
      ? `<button class="todo-due-pill state-${dueInfo.state}" type="button" title="${window.TagService.escapeHtml(dueInfo.fullLabel)} • клик для изменения">${ICONS.calendarMini}<span>${window.TagService.escapeHtml(dueInfo.label)}</span></button>`
      : "";

    const titleBlockHtml = isEditingTitle
      ? `
        <div class="todo-inline-edit">
          <textarea class="todo-inline-input" rows="1" maxlength="200" aria-label="Редактировать задачу">${window.TagService.escapeHtml(todo.text)}</textarea>
          <div class="todo-inline-edit-btns">
            <button class="todo-inline-save" type="button" title="Сохранить (Enter)">${ICONS.save}</button>
            <button class="todo-inline-cancel" type="button" title="Отмена (Esc)">${ICONS.del}</button>
          </div>
        </div>
      `
      : `
        <div class="todo-title-row">
          ${todo.pinned ? `<span class="todo-pin-badge" title="Закреплено">${ICONS.pin}</span>` : ""}
          <span class="todo-text" title="Двойной клик для редактирования">${window.TagService.escapeHtml(todo.text)}</span>
        </div>
      `;

    let noteBlockHtml = "";
    if (isEditingNote) {
      noteBlockHtml = `
        <div class="todo-note-editor">
          <textarea class="todo-note-textarea" placeholder="Добавьте детали, подпункты или ссылки…" maxlength="1500">${window.TagService.escapeHtml(todo.notes || "")}</textarea>
          <div class="todo-note-editor-bar">
            <span class="todo-note-hint desktop-only">Ctrl + Enter — сохранить · клик мимо — автосохранение</span>
            <div class="todo-note-editor-btns">
              <button class="todo-note-cancel" type="button">Отмена</button>
              <button class="todo-note-save" type="button">Сохранить</button>
            </div>
          </div>
        </div>
      `;
    } else if (isNoteExpanded) {
      noteBlockHtml = `
        <div class="todo-note-view">
          <div class="todo-note-content">${window.TaskService.renderNotesHtml(todo.notes)}</div>
          <button class="todo-note-edit-inline" type="button">Изменить</button>
        </div>
      `;
    }

    li.innerHTML = `
      <button class="check-btn" title="${todo.done ? "Вернуть в активные" : "Отметить выполненным"}" type="button">
        ${ICONS.check}
      </button>
      <div class="todo-body">
        ${titleBlockHtml}
        ${noteBlockHtml}
        <div class="todo-bottom-row">
          <div class="todo-bottom-left">
            <div class="todo-tags-row">
              ${k.tagsRowHtml}
            </div>
            <div class="todo-meta">
              ${dueBadgeHtml}
              ${noteBadgeHtml}
              <span class="todo-date" title="${window.TagService.escapeHtml(createdTooltip)}">${ICONS.created} ${window.TagService.escapeHtml(createdShort)}</span>
              ${doneDateHtml}
            </div>
          </div>
          <div class="todo-actions">
            <button class="todo-act-btn priority-btn ${prioVal ? `has-priority tone-${prioInfo.tone}` : ""}" title="${prioVal ? `Приоритет: ${prioInfo.label} (${prioInfo.code}) • изменить` : "Указать приоритет"}" type="button">
              ${prioVal ? ICONS.flagFilled : ICONS.flag}
            </button>
            <button class="todo-act-btn tag-act-btn" title="Теги задачи" type="button">
              ${ICONS.tag}
            </button>
            <button class="todo-act-btn due-btn ${todo.due_date ? "has-due" : ""}" title="${todo.due_date ? "Изменить срок" : "Указать срок"}" type="button">
              ${ICONS.calendar}
            </button>
            ${todo.due_date ? `<button class="todo-act-btn unschedule-btn" title="Убрать из предстоящих (снять срок)" type="button">${ICONS.calendarOff}</button>` : ""}
            <button class="todo-act-btn pin-btn ${todo.pinned ? "active" : ""}" title="${todo.pinned ? "Открепить" : "Закрепить наверху"}" type="button">
              ${ICONS.pin}
            </button>
            <button class="todo-act-btn note-btn ${hasNotes ? "has-note" : ""} ${isEditingNote ? "is-open" : ""}" title="${isEditingNote ? "Сохранить и закрыть заметку" : (hasNotes ? "Редактировать заметку" : "Добавить заметку")}" type="button">
              ${ICONS.note}
            </button>
            <button class="todo-act-btn edit-btn" title="Редактировать задачу" type="button">
              ${ICONS.edit}
            </button>
            <span class="todo-actions-sep" aria-hidden="true"></span>
            <button class="todo-act-btn del-btn" title="Удалить задачу" type="button">
              ${ICONS.del}
            </button>
          </div>
        </div>
      </div>
    `;

    li.querySelector(".check-btn").addEventListener("click", () => ctx.onToggleDone(todo));
    li.querySelector(".pin-btn").addEventListener("click", () => ctx.onTogglePin(todo));
    li.querySelector(".priority-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.PriorityUI?.openPopover({ mode: "todo", todoId: todo.id, anchorEl: e.currentTarget });
    });
    li.querySelector(".tag-act-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.TagUI?.openPopover({ mode: "todo", todoId: todo.id, anchorEl: e.currentTarget });
    });
    li.querySelectorAll(".due-btn, .todo-due-pill").forEach((trigger) => {
      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        window.PriorityUI?.closePopover();
        window.DatePickerUI?.openPopover({ mode: "todo", todoId: todo.id, anchorEl: trigger });
      });
    });
    li.querySelector(".unschedule-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.DatePickerUI?.closePopover();
      window.PriorityUI?.closePopover();
      window.TagUI?.closePopover();
      ctx.onUpdateTodo(todo.id, { due_date: null, updated_at: new Date().toISOString() });
    });
    li.querySelector(".note-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      startNoteEdit(todo.id);
    });
    li.querySelector(".edit-btn").addEventListener("click", () => startTitleEdit(todo.id));
    li.querySelector(".del-btn").addEventListener("click", () => requestSoftDelete(li, todo));

    const textEl = li.querySelector(".todo-text");
    if (textEl) {
      textEl.addEventListener("click", (e) => {
        const isTouchLike = document.body.classList.contains("device-mobile") ||
          window.matchMedia?.("(pointer: coarse)")?.matches;

        if (isTouchLike) {
          const now = Date.now();
          if (lastTextTap.id === todo.id && now - lastTextTap.time <= 360) {
            lastTextTap = { id: null, time: 0 };
            e.stopPropagation();
            startTitleEdit(todo.id);
            return;
          }
          lastTextTap = { id: todo.id, time: now };
        }

        if (!li.closest(".board-col, .cal-side-card")) return;
        const isClamped = textEl.scrollHeight > textEl.clientHeight + 2;
        if (isClamped || li.classList.contains("is-text-expanded")) {
          e.stopPropagation();
          li.classList.toggle("is-text-expanded");
        }
      });
      textEl.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        startTitleEdit(todo.id);
      });
    }

    li.querySelector(".todo-note-badge")?.addEventListener("click", () => toggleNoteExpand(todo));
    li.querySelector(".todo-note-edit-inline")?.addEventListener("click", () => startNoteEdit(todo.id));

    if (isEditingTitle) {
      const inputEl = li.querySelector(".todo-inline-input");
      let committed = false;

      const finish = (save) => {
        if (committed) return;
        committed = true;
        if (save) {
          saveTitleEdit(todo, inputEl.value);
        } else {
          editingTitleId = null;
          ctx.onRequestRender();
        }
      };

      requestAnimationFrame(() => autoResizeTitleInput(inputEl));

      inputEl.addEventListener("input", () => {
        if (/[\r\n]/.test(inputEl.value)) {
          const pos = inputEl.selectionStart || 0;
          inputEl.value = inputEl.value.replace(/\r?\n+/g, " ");
          const nextPos = Math.min(pos, inputEl.value.length);
          inputEl.setSelectionRange(nextPos, nextPos);
        }
        autoResizeTitleInput(inputEl);
      });

      inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        }
      });

      li.querySelector(".todo-inline-save").addEventListener("pointerdown", (e) => {
        e.preventDefault();
        finish(true);
      });
      li.querySelector(".todo-inline-cancel").addEventListener("pointerdown", (e) => {
        e.preventDefault();
        finish(false);
      });
      inputEl.addEventListener("blur", () => finish(true));
    }

    if (isEditingNote) {
      const area = li.querySelector(".todo-note-textarea");
      area.addEventListener("input", () => autoResizeTextarea(area));
      area.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          saveNoteEdit(todo, area.value);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          editingNoteId = null;
          ctx.onRequestRender();
        }
      });

      li.querySelector(".todo-note-save").addEventListener("click", () => saveNoteEdit(todo, area.value));
      li.querySelector(".todo-note-cancel").addEventListener("click", () => {
        editingNoteId = null;
        ctx.onRequestRender();
      });
    }

    const tagsRow = li.querySelector(".todo-tags-row");
    if (tagsRow) {
      bindTagRowHandlers(tagsRow, todo.id);
    }

    return li;
  }

  // Точечная синхронизация DOM-списка: не трогает неизменившиеся карточки,
  // а при смене тегов обновляет только .todo-tags-row внутри нужной карточки
  function syncList(listEl, shownTodos, validIdSet, loadMoreNode = null) {
    listEl.classList.remove("is-empty");

    // Убираем служебные узлы (.empty, .load-more-item) и собираем карту существующих карточек
    const existingMap = new Map();
    Array.from(listEl.children).forEach((child) => {
      if (child.classList.contains("todo-item") && child.dataset.id) {
        existingMap.set(child.dataset.id, child);
      } else {
        child.remove();
      }
    });

    const desiredNodes = shownTodos.map((todo) => {
      const keys = computeCardKeys(todo, validIdSet);
      const existing = existingMap.get(todo.id);

      if (existing) {
        existingMap.delete(todo.id);

        // Полностью совпадает — оставляем DOM-узел нетронутым
        if (existing._fullKey === keys.fullKey) {
          return existing;
        }

        // Изменились ТОЛЬКО теги — обновляем .todo-tags-row точечно на месте
        if (existing._bodyKey === keys.bodyKey && existing._tagsSig !== keys.tagsSig) {
          const tagsRow = existing.querySelector(".todo-tags-row");
          if (tagsRow) {
            tagsRow.innerHTML = keys.tagsRowHtml;
            bindTagRowHandlers(tagsRow, todo.id);
            existing._tagsSig = keys.tagsSig;
            existing._fullKey = keys.fullKey;
            return existing;
          }
        }

        // Иначе создаём обновлённую карточку и аккуратно заменяем только её
        const fresh = createCard(todo, validIdSet, keys);
        existing.replaceWith(fresh);
        return fresh;
      }

      return createCard(todo, validIdSet, keys);
    });

    // Удаляем ушедшие из видимого списка карточки
    existingMap.forEach((staleNode) => staleNode.remove());

    // Выравниваем порядок узлов без лишних перемещений
    desiredNodes.forEach((node, index) => {
      const currentAtPos = listEl.children[index];
      if (currentAtPos !== node) {
        listEl.insertBefore(node, currentAtPos || null);
      }
    });

    if (loadMoreNode) {
      listEl.appendChild(loadMoreNode);
    }
  }

  function syncScrollShadow() {
    if (!els.scrollArea || !els.topFixed) return;
    els.topFixed.classList.toggle("is-scrolled", els.scrollArea.scrollTop > 4);
  }

  function init(context) {
    ctx = context;
    cacheElements();

    els.undoBtn?.addEventListener("click", undoDelete);
    els.undoClose?.addEventListener("click", flushPendingDelete);
    els.scrollArea?.addEventListener("scroll", syncScrollShadow, { passive: true });

    // Закрытие редактора заметки по клику вне его области (с автосохранением)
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

    window.addEventListener("pagehide", flushPendingDelete);
  }

  return {
    init,
    createCard,
    syncList,
    markJustCreated,
    getPendingDeleteIds,
    isEditing,
    cancelActiveEdit,
    flushPendingDelete,
    resetState,
    syncScrollShadow
  };
})();
