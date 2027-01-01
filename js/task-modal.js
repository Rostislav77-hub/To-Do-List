// ==========================================
// МОДУЛЬ ОКНА «НАСТРОЙКА ЗАДАЧИ» (TaskModalUI — v1.11.0)
// Единое окно для всех свойств задачи: название, заметка со ссылками,
// срок и время, приоритет, теги, закрепление, метаданные и задел под папки/уведомления.
// ==========================================
window.TaskModalUI = (() => {
  const QUICK_TIMES = ["09:00", "13:00", "18:00", "21:00"];
  const PRIORITY_OPTIONS = [
    { value: null, label: "Без", tone: "none" },
    { value: 1, label: "P1", tone: "p1" },
    { value: 2, label: "P2", tone: "p2" },
    { value: 3, label: "P3", tone: "p3" }
  ];

  let ctx = null;
  let activeTodoId = null;
  let saveTimer = null;
  const els = {};

  function cacheElements() {
    els.overlay = document.getElementById("task-settings-modal");
    els.card = document.getElementById("task-modal-card");
    els.doneBtn = document.getElementById("tm-done-btn");
    els.doneLabel = document.getElementById("tm-done-label");
    els.pinBtn = document.getElementById("tm-pin-btn");
    els.deleteBtn = document.getElementById("tm-delete-btn");
    els.closeBtn = document.getElementById("tm-close-btn");
    els.titleInput = document.getElementById("tm-title-input");
    els.noteInput = document.getElementById("tm-note-input");
    els.noteLinks = document.getElementById("tm-note-links");
    els.dueTrigger = document.getElementById("tm-due-trigger");
    els.dueLabel = document.getElementById("tm-due-label");
    els.dueQuickRow = document.getElementById("tm-due-quick");
    els.timeInput = document.getElementById("tm-time-input");
    els.timeClearBtn = document.getElementById("tm-time-clear");
    els.timePresets = document.getElementById("tm-time-presets");
    els.priorityRow = document.getElementById("tm-priority-row");
    els.tagsRow = document.getElementById("tm-tags-row");
    els.metaFooter = document.getElementById("tm-meta-footer");
  }

  function getActiveTodo() {
    if (!activeTodoId || !ctx) return null;
    return ctx.getTodos().find((t) => t.id === activeTodoId) || null;
  }

  function isOpen() {
    return Boolean(activeTodoId && els.overlay && !els.overlay.classList.contains("hidden"));
  }

  function getOpenTodoId() {
    return isOpen() ? activeTodoId : null;
  }

  function autoResize(el, minH, maxH) {
    if (!el) return;
    el.style.height = "auto";
    const needed = el.scrollHeight + 2;
    const clamped = Math.min(maxH, Math.max(minH, needed));
    el.style.height = clamped + "px";
    el.style.overflowY = needed > maxH ? "auto" : "hidden";
  }

  function extractLinks(text) {
    if (!text) return [];
    const matches = String(text).match(/https?:\/\/[^\s<]+/g) || [];
    const seen = new Set();
    const result = [];
    for (const raw of matches) {
      let url = raw;
      while (/[.,!?;:)\]]$/.test(url)) url = url.slice(0, -1);
      if (url && !seen.has(url)) {
        seen.add(url);
        result.push(url);
      }
    }
    return result.slice(0, 6);
  }

  function renderNoteLinks(notesText) {
    if (!els.noteLinks) return;
    const links = extractLinks(notesText);
    if (!links.length) {
      els.noteLinks.classList.add("hidden");
      els.noteLinks.innerHTML = "";
      return;
    }
    els.noteLinks.classList.remove("hidden");
    els.noteLinks.innerHTML = links.map((url) => {
      let shortLabel = url.replace(/^https?:\/\/(www\.)?/i, "");
      if (shortLabel.length > 38) shortLabel = shortLabel.slice(0, 35) + "…";
      return `
        <a class="tm-link-chip" href="${window.TagService.escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
            <polyline points="15 3 21 3 21 9"/>
            <line x1="10" y1="14" x2="21" y2="3"/>
          </svg>
          <span>${window.TagService.escapeHtml(shortLabel)}</span>
        </a>
      `;
    }).join("");
  }

  function flushTextEdits() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const todo = getActiveTodo();
    if (!todo) return;

    const patch = {};
    if (els.titleInput) {
      const nextTitle = els.titleInput.value.replace(/\r?\n+/g, " ").replace(/\s{2,}/g, " ").trim();
      if (nextTitle && nextTitle !== todo.text) {
        patch.text = nextTitle;
      }
    }
    if (els.noteInput) {
      const nextNote = els.noteInput.value.replace(/\s+$/, "");
      if (nextNote !== (todo.notes || "")) {
        patch.notes = nextNote;
      }
    }

    if (Object.keys(patch).length > 0) {
      patch.updated_at = new Date().toISOString();
      ctx?.onUpdateTodo?.(todo.id, patch);
    }
  }

  function scheduleTextSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushTextEdits();
    }, 420);
  }

  function renderContent(preserveInputs = false) {
    const todo = getActiveTodo();
    if (!todo) {
      close(true);
      return;
    }

    const DS = window.DateService;
    const TS = window.TaskService;
    const tags = ctx.getTags();
    const validIds = new Set(tags.map((t) => t.id));
    const todoTagIds = window.TagService.getTodoTagIds(todo, validIds);
    const prioVal = window.PriorityService ? window.PriorityService.normalize(todo.priority) : (todo.priority ?? null);

    // Статус и закреп
    if (els.doneBtn) {
      els.doneBtn.classList.toggle("is-done", Boolean(todo.done));
      els.doneBtn.title = todo.done ? "Вернуть в активные" : "Отметить выполненной";
    }
    if (els.doneLabel) {
      els.doneLabel.textContent = todo.done ? "Выполнено" : "Активная";
    }
    if (els.pinBtn) {
      els.pinBtn.classList.toggle("active", Boolean(todo.pinned));
      els.pinBtn.title = todo.pinned ? "Открепить" : "Закрепить наверху";
      els.pinBtn.setAttribute("aria-pressed", String(Boolean(todo.pinned)));
    }
    if (els.card) {
      els.card.classList.toggle("is-done", Boolean(todo.done));
    }

    // Название и заметка (не перетираем, если пользователь прямо сейчас печатает)
    if (els.titleInput && (!preserveInputs || document.activeElement !== els.titleInput)) {
      els.titleInput.value = todo.text || "";
      autoResize(els.titleInput, 36, 200);
    }
    if (els.noteInput && (!preserveInputs || document.activeElement !== els.noteInput)) {
      els.noteInput.value = todo.notes || "";
      autoResize(els.noteInput, 76, 240);
    }
    renderNoteLinks(els.noteInput ? els.noteInput.value : (todo.notes || ""));

    // Срок (дата)
    const dueInfo = todo.due_date && DS ? DS.getDueInfo(todo.due_date, todo.done, todo.due_time) : { state: "none", label: "" };
    if (els.dueTrigger && els.dueLabel) {
      els.dueTrigger.className = `tm-due-trigger ${dueInfo.state !== "none" ? `state-${dueInfo.state}` : ""}`;
      els.dueLabel.textContent = dueInfo.state !== "none" ? dueInfo.dateLabel : "Выбрать дату";
    }

    if (els.dueQuickRow && DS) {
      const tKey = DS.todayKey();
      const tomKey = DS.tomorrowKey();
      const isToday = todo.due_date === tKey;
      const isTom = todo.due_date === tomKey;
      els.dueQuickRow.innerHTML = `
        <button class="tm-quick-chip ${isToday ? "active" : ""}" data-quick-date="${tKey}" type="button" title="${isToday ? "Нажмите ещё раз, чтобы убрать" : ""}">Сегодня</button>
        <button class="tm-quick-chip ${isTom ? "active" : ""}" data-quick-date="${tomKey}" type="button" title="${isTom ? "Нажмите ещё раз, чтобы убрать" : ""}">Завтра</button>
        ${todo.due_date ? `<button class="tm-quick-chip is-clear" data-quick-date="" type="button" title="Убрать срок">Убрать</button>` : ""}
      `;
    }

    // Время
    const curTime = todo.due_time || "";
    if (els.timeInput && document.activeElement !== els.timeInput) {
      els.timeInput.value = curTime;
    }
    if (els.timeClearBtn) {
      els.timeClearBtn.classList.toggle("hidden", !curTime);
    }
    if (els.timePresets) {
      els.timePresets.innerHTML = QUICK_TIMES.map((t) => `
        <button class="tm-quick-chip ${curTime === t ? "active" : ""}" data-quick-time="${t}" type="button">${t}</button>
      `).join("");
    }

    // Приоритет
    if (els.priorityRow) {
      els.priorityRow.innerHTML = PRIORITY_OPTIONS.map((opt) => {
        const active = prioVal === opt.value;
        return `
          <button class="tm-prio-btn tone-${opt.tone} ${active ? "active" : ""}" data-prio="${opt.value ?? ""}" type="button" aria-pressed="${String(active)}">
            ${opt.value ? `<span class="tm-prio-dot"></span>` : ""}
            <span>${opt.label}</span>
          </button>
        `;
      }).join("");
    }

    // Теги
    if (els.tagsRow) {
      const tagBtns = tags.map((tag) => {
        const active = todoTagIds.includes(tag.id);
        const disabled = !active && todoTagIds.length >= window.TagService.MAX_TAGS_PER_TODO;
        const color = window.TagService.sanitizeColor(tag.color);
        return `
          <button
            class="tm-tag-chip ${active ? "active" : ""} ${disabled ? "is-maxed" : ""}"
            data-tag-id="${window.TagService.escapeHtml(tag.id)}"
            type="button"
            style="--tag-c:${color}"
            title="${disabled ? `Максимум ${window.TagService.MAX_TAGS_PER_TODO} тега на задачу` : ""}"
          >
            <span class="tm-tag-dot"></span>
            <span>${window.TagService.escapeHtml(tag.name)}</span>
          </button>
        `;
      }).join("");

      els.tagsRow.innerHTML = `
        ${tagBtns}
        <button class="tm-tag-create-btn" id="tm-create-tag-btn" type="button">+ Новый тег</button>
      `;
    }

    // Метаданные внизу окна (дата создания / изменения / выполнения)
    if (els.metaFooter && TS) {
      const parts = [];
      if (todo.created_at) {
        parts.push(`<span>Создано: ${window.TagService.escapeHtml(TS.formatFullDate(todo.created_at))}</span>`);
      }
      if (todo.done && todo.done_at) {
        parts.push(`<span class="is-done">Выполнено: ${window.TagService.escapeHtml(TS.formatFullDate(todo.done_at))}</span>`);
      } else if (todo.updated_at && todo.updated_at !== todo.created_at) {
        parts.push(`<span>Изменено: ${window.TagService.escapeHtml(TS.formatFullDate(todo.updated_at))}</span>`);
      }
      els.metaFooter.innerHTML = parts.join(`<span class="tm-meta-dot" aria-hidden="true">·</span>`);
    }
  }

  function open(todoId, { focusNote = false, fromHistory = false } = {}) {
    if (!todoId || !ctx) return;
    const todo = ctx.getTodos().find((t) => t.id === todoId);
    if (!todo) return;

    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    window.BoardUI?.closeJumpPopover();

    const wasOpen = isOpen();
    activeTodoId = todoId;
    els.overlay?.classList.remove("hidden");
    renderContent(false);

    if (!wasOpen && fromHistory !== true) {
      window.HistoryManager?.push();
    }

    requestAnimationFrame(() => {
      autoResize(els.titleInput, 36, 200);
      autoResize(els.noteInput, 76, 240);
      if (focusNote && els.noteInput) {
        els.noteInput.focus();
        try {
          const end = els.noteInput.value.length;
          els.noteInput.setSelectionRange(end, end);
        } catch (_) {}
      }
    });
  }

  function close(fromHistory = false) {
    const wasOpen = isOpen();
    if (wasOpen) {
      flushTextEdits();
    }
    window.DatePickerUI?.closePopover();
    activeTodoId = null;
    els.overlay?.classList.add("hidden");
    if (wasOpen && fromHistory !== true) {
      window.HistoryManager?.notifyModalClosed();
    }
  }

  function refresh() {
    if (!isOpen()) return;
    renderContent(true);
  }

  function init(context) {
    ctx = context;
    cacheElements();

    els.overlay?.addEventListener("click", (e) => {
      if (e.target === els.overlay) close(false);
    });

    els.closeBtn?.addEventListener("click", () => close(false));

    els.doneBtn?.addEventListener("click", () => {
      const todo = getActiveTodo();
      if (!todo) return;
      flushTextEdits();
      ctx?.onToggleDone?.(todo);
    });

    els.pinBtn?.addEventListener("click", () => {
      const todo = getActiveTodo();
      if (!todo) return;
      flushTextEdits();
      ctx?.onTogglePin?.(todo);
    });

    els.deleteBtn?.addEventListener("click", () => {
      const todo = getActiveTodo();
      if (!todo) return;
      const targetId = todo.id;
      close(false);
      ctx?.onRequestDelete?.(targetId);
    });

    els.titleInput?.addEventListener("input", () => {
      if (/[\r\n]/.test(els.titleInput.value)) {
        const pos = els.titleInput.selectionStart || 0;
        els.titleInput.value = els.titleInput.value.replace(/\r?\n+/g, " ");
        const nextPos = Math.min(pos, els.titleInput.value.length);
        try { els.titleInput.setSelectionRange(nextPos, nextPos); } catch (_) {}
      }
      autoResize(els.titleInput, 36, 200);
      scheduleTextSave();
    });

    els.titleInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        flushTextEdits();
        els.titleInput.blur();
      }
    });

    els.titleInput?.addEventListener("blur", flushTextEdits);

    els.noteInput?.addEventListener("input", () => {
      autoResize(els.noteInput, 76, 240);
      renderNoteLinks(els.noteInput.value);
      scheduleTextSave();
    });

    els.noteInput?.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        close(false);
      }
    });

    els.noteInput?.addEventListener("blur", flushTextEdits);

    // Срок: кнопка календаря + быстрые чипы (повторный клик снимает дату)
    els.dueTrigger?.addEventListener("click", (e) => {
      e.stopPropagation();
      const todo = getActiveTodo();
      if (!todo) return;
      flushTextEdits();
      window.DatePickerUI?.openPopover({ mode: "todo", todoId: todo.id, anchorEl: els.dueTrigger });
    });

    els.dueQuickRow?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-quick-date]");
      if (!btn) return;
      const todo = getActiveTodo();
      if (!todo) return;
      flushTextEdits();
      const target = btn.dataset.quickDate || null;
      const nextDate = target && target === todo.due_date ? null : target;
      const nextTime = nextDate ? (todo.due_time || null) : null;
      ctx?.onUpdateTodo?.(todo.id, {
        due_date: nextDate,
        due_time: nextTime,
        updated_at: new Date().toISOString()
      });
    });

    // Время: ввод, очистка и быстрые пресеты
    const applyModalTime = (rawTime) => {
      const todo = getActiveTodo();
      if (!todo) return;
      flushTextEdits();
      const cleanTime = window.DateService?.normalizeTime(rawTime) || null;
      const nextDate = todo.due_date || (cleanTime ? window.DateService?.todayKey() : null);
      ctx?.onUpdateTodo?.(todo.id, {
        due_date: nextDate,
        due_time: cleanTime,
        updated_at: new Date().toISOString()
      });
    };

    els.timeInput?.addEventListener("change", (e) => applyModalTime(e.target.value || null));
    els.timeClearBtn?.addEventListener("click", () => applyModalTime(null));
    els.timePresets?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-quick-time]");
      if (!btn) return;
      const todo = getActiveTodo();
      if (!todo) return;
      const val = btn.dataset.quickTime;
      applyModalTime(todo.due_time === val ? null : val);
    });

    // Приоритет
    els.priorityRow?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-prio]");
      if (!btn) return;
      const todo = getActiveTodo();
      if (!todo) return;
      flushTextEdits();
      const raw = btn.dataset.prio;
      const nextPrio = raw ? window.PriorityService?.normalize(Number(raw)) : null;
      ctx?.onUpdateTodo?.(todo.id, {
        priority: nextPrio,
        updated_at: new Date().toISOString()
      });
    });

    // Теги
    els.tagsRow?.addEventListener("click", (e) => {
      if (e.target.closest("#tm-create-tag-btn")) {
        flushTextEdits();
        window.TagUI?.openModal(null, "", false);
        return;
      }
      const btn = e.target.closest("[data-tag-id]");
      if (!btn) return;
      const todo = getActiveTodo();
      if (!todo) return;
      flushTextEdits();

      const tagId = btn.dataset.tagId;
      const validIds = new Set(ctx.getTags().map((t) => t.id));
      const cur = window.TagService.getTodoTagIds(todo, validIds);
      let next;
      if (cur.includes(tagId)) {
        next = cur.filter((id) => id !== tagId);
      } else {
        if (cur.length >= window.TagService.MAX_TAGS_PER_TODO) return;
        next = [...cur, tagId];
      }
      ctx?.onUpdateTodoTags?.(todo.id, next);
    });
  }

  return {
    init,
    open,
    close,
    refresh,
    isOpen,
    getOpenTodoId
  };
})();
