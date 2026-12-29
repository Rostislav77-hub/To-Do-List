// ==========================================
// МОДУЛЬ ПРИОРИТЕТОВ (PriorityService + PriorityUI)
// 4 уровня (P1 / P2 / P3 / Без приоритета), быстрый ввод !1 / !2 / !3,
// умная сортировка списков и плавающий поповер выбора
// ==========================================
window.PriorityService = (() => {
  const LEVELS = [
    { value: 1, code: "P1", label: "Высокий", hint: "Срочно и важно", tone: "p1" },
    { value: 2, code: "P2", label: "Средний", hint: "Важно", tone: "p2" },
    { value: 3, code: "P3", label: "Низкий", hint: "В планах", tone: "p3" },
    { value: null, code: "", label: "Без приоритета", hint: "По умолчанию", tone: "none" }
  ];

  const LEVEL_MAP = {
    1: LEVELS[0],
    2: LEVELS[1],
    3: LEVELS[2],
    null: LEVELS[3]
  };

  function normalize(value) {
    if (value === 1 || value === 2 || value === 3) return value;
    if (typeof value === "string") {
      const m = value.trim().match(/^p?([1-3])$/i);
      if (m) return Number(m[1]);
    }
    return null;
  }

  function getInfo(value) {
    const norm = normalize(value);
    return LEVEL_MAP[norm] || LEVEL_MAP[null];
  }

  function rank(value) {
    const norm = normalize(value);
    return norm === null ? 4 : norm;
  }

  // Быстрый парсинг приоритета из текста задачи: !1, !2, !3 или !p1, !p2, !p3
  function extractFromText(rawText) {
    const src = String(rawText || "");
    let matched = null;
    const regex = /(?:^|\s)!p?([1-3])(?=\s|$)/gi;
    let m;
    while ((m = regex.exec(src)) !== null) {
      matched = Number(m[1]);
    }
    if (matched === null) {
      return { cleanText: src.trim(), priority: null };
    }
    const stripped = src
      .replace(/(?:^|\s)!p?[1-3](?=\s|$)/gi, " ")
      .replace(/\s{2,}/g, " ")
      .trim();

    if (!stripped) {
      return { cleanText: src.trim(), priority: null };
    }
    return { cleanText: stripped, priority: matched };
  }

  // Стабильная сортировка с учётом приоритета (сохраняет порядок закреплённых и сроков)
  function sortTodos(list, status = "active") {
    if (!Array.isArray(list) || list.length <= 1) return list;
    if (status === "done") return list;

    const todayKey = window.DateService?.todayKey?.() || null;

    return list.slice().sort((a, b) => {
      // Выполненные задачи в общем списке всегда ниже активных и не перемешиваются по приоритету
      const aDone = !!a.done;
      const bDone = !!b.done;
      if (aDone !== bDone) return aDone ? 1 : -1;
      if (aDone && bDone) return 0;

      if (status === "upcoming") {
        // Сохраняем группировку по дате срока (раньше -> выше), внутри дня сортируем по закрепу и приоритету
        const aDue = a.due_date || "9999-99-99";
        const bDue = b.due_date || "9999-99-99";
        if (aDue !== bDue) return aDue < bDue ? -1 : 1;
      }

      const aPin = !!a.pinned;
      const bPin = !!b.pinned;
      if (aPin !== bPin) return aPin ? -1 : 1;

      if (status === "today" && todayKey) {
        const aOverdue = Boolean(a.due_date && a.due_date < todayKey);
        const bOverdue = Boolean(b.due_date && b.due_date < todayKey);
        if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
      }

      const rDiff = rank(a.priority) - rank(b.priority);
      if (rDiff !== 0) return rDiff;

      return 0;
    });
  }

  return {
    LEVELS,
    normalize,
    getInfo,
    rank,
    extractFromText,
    sortTodos
  };
})();

window.PriorityUI = (() => {
  let ctx = null;
  let popoverEl = null;
  let composerWrapEl = null;
  let popoverState = null; // { mode: 'composer' | 'todo', todoId, anchorEl }

  const FLAG_OUTLINE_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4"/></svg>`;
  const FLAG_FILLED_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4" fill="currentColor" fill-opacity="0.28"/></svg>`;
  const CHECK_SVG = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const CLEAR_SVG = `<svg width="11" height="11" viewBox="0 0 15 15" fill="none" aria-hidden="true"><path d="M3 3l9 9M12 3l-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

  function getCurrentValue() {
    if (!popoverState || !ctx) return null;
    if (popoverState.mode === "custom") {
      return window.PriorityService.normalize(popoverState.value);
    }
    if (popoverState.mode === "composer") {
      return window.PriorityService.normalize(ctx.getComposerPriority?.());
    }
    const todo = (ctx.getTodos?.() || []).find((t) => t.id === popoverState.todoId);
    return window.PriorityService.normalize(todo?.priority);
  }

  function applyPriority(nextVal) {
    if (!popoverState || !ctx) return;
    const norm = window.PriorityService.normalize(nextVal);
    const { mode, todoId, onSelect } = popoverState;
    closePopover();

    if (mode === "custom") {
      onSelect?.(norm);
    } else if (mode === "composer") {
      ctx.setComposerPriority?.(norm);
    } else if (todoId) {
      ctx.onUpdateTodoPriority?.(todoId, norm);
    }
  }

  function positionPopover(anchorEl) {
    if (!popoverEl || !anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(220, vw - 16);

    popoverEl.style.width = `${width}px`;
    popoverEl.style.visibility = "hidden";
    popoverEl.classList.remove("hidden");

    const popHeight = popoverEl.offsetHeight || 190;
    let left = rect.left;
    if (left + width > vw - 10) left = Math.max(10, vw - width - 10);
    if (left < 10) left = 10;

    let top = rect.bottom + 6;
    if (top + popHeight > vh - 10) {
      top = Math.max(10, rect.top - popHeight - 6);
    }

    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(top)}px`;
    popoverEl.style.visibility = "visible";
  }

  function renderPopover() {
    if (!popoverEl) return;
    const current = getCurrentValue();

    popoverEl.innerHTML = `
      <div class="priority-popover-list" role="menu">
        ${window.PriorityService.LEVELS.map((lvl) => {
          const isSelected = current === lvl.value;
          const valAttr = lvl.value === null ? "" : String(lvl.value);
          const icon = lvl.value === null ? FLAG_OUTLINE_SVG : FLAG_FILLED_SVG;
          const badge = lvl.code ? `<span class="priority-opt-code">${lvl.code}</span>` : "";
          return `
            <button class="priority-opt-btn tone-${lvl.tone} ${isSelected ? "selected" : ""}" data-priority="${valAttr}" type="button" role="menuitemradio" aria-checked="${isSelected}">
              <span class="priority-opt-left">
                <span class="priority-opt-icon">${icon}</span>
                <span class="priority-opt-label">${lvl.label}</span>
              </span>
              <span class="priority-opt-right">
                ${badge}
                ${isSelected ? `<span class="priority-opt-check">${CHECK_SVG}</span>` : ""}
              </span>
            </button>
          `;
        }).join("")}
      </div>
    `;

    popoverEl.querySelectorAll(".priority-opt-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const raw = btn.dataset.priority;
        applyPriority(raw ? Number(raw) : null);
      });
    });
  }

  function openPopover({ mode, todoId = null, anchorEl, value = null, onSelect = null }) {
    if (!popoverEl || !anchorEl) return;

    // Повторный клик по той же кнопке закрывает поповер
    if (
      popoverState &&
      !popoverEl.classList.contains("hidden") &&
      popoverState.mode === mode &&
      popoverState.todoId === todoId &&
      popoverState.anchorEl === anchorEl
    ) {
      closePopover();
      return;
    }

    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.BoardUI?.closeJumpPopover?.();

    popoverState = { mode, todoId, anchorEl, value, onSelect };
    renderPopover();
    positionPopover(anchorEl);
  }

  function closePopover() {
    if (!popoverEl) return;
    popoverEl.classList.add("hidden");
    popoverState = null;
  }

  function isOpen() {
    return Boolean(popoverEl && !popoverEl.classList.contains("hidden"));
  }

  function renderComposerButton() {
    if (!composerWrapEl || !ctx) return;
    const current = window.PriorityService.normalize(ctx.getComposerPriority?.());

    if (current === null) {
      composerWrapEl.innerHTML = `
        <button class="composer-tag-btn composer-priority-btn" id="composer-priority-btn" type="button" title="Указать приоритет (!1, !2, !3)">
          ${FLAG_OUTLINE_SVG}
          <span>Приоритет</span>
        </button>
      `;
      composerWrapEl.querySelector("#composer-priority-btn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        openPopover({ mode: "composer", anchorEl: e.currentTarget });
      });
      return;
    }

    const info = window.PriorityService.getInfo(current);
    composerWrapEl.innerHTML = `
      <div class="composer-priority-chip tone-${info.tone}">
        <button class="composer-priority-chip-main" id="composer-priority-btn" type="button" title="Приоритет: ${info.label} (${info.code}) • изменить">
          ${FLAG_FILLED_SVG}
          <span>${info.code}</span>
        </button>
        <button class="composer-priority-chip-clear" id="composer-priority-clear" type="button" title="Убрать приоритет" aria-label="Убрать приоритет">
          ${CLEAR_SVG}
        </button>
      </div>
    `;

    composerWrapEl.querySelector("#composer-priority-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      openPopover({ mode: "composer", anchorEl: e.currentTarget.closest(".composer-priority-chip") || e.currentTarget });
    });
    composerWrapEl.querySelector("#composer-priority-clear")?.addEventListener("click", (e) => {
      e.stopPropagation();
      closePopover();
      ctx.setComposerPriority?.(null);
    });
  }

  function init(context) {
    ctx = context;
    popoverEl = document.getElementById("priority-popover");
    composerWrapEl = document.getElementById("composer-priority-wrap");

    document.addEventListener("pointerdown", (e) => {
      if (!isOpen()) return;
      if (popoverEl.contains(e.target)) return;
      if (popoverState?.anchorEl?.contains?.(e.target)) return;
      closePopover();
    });

    document.addEventListener("keydown", (e) => {
      if (!isOpen()) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closePopover();
        return;
      }
      if (e.key === "1" || e.key === "2" || e.key === "3") {
        e.preventDefault();
        e.stopPropagation();
        applyPriority(Number(e.key));
      } else if (e.key === "0" || e.key === "4") {
        e.preventDefault();
        e.stopPropagation();
        applyPriority(null);
      }
    }, true);

    window.addEventListener("resize", () => {
      if (isOpen()) closePopover();
    });

    window.addEventListener("scroll", () => {
      if (isOpen()) closePopover();
    }, true);

    renderComposerButton();
  }

  return {
    init,
    openPopover,
    closePopover,
    isOpen,
    renderComposerButton
  };
})();
