// ==========================================
// МОДУЛЬ СРОКОВ (DateService + DatePickerUI)
// Работа с YYYY-MM-DD (без сдвигов часовых поясов) и плавающий мини-календарь
// ==========================================
window.DateService = (() => {
  const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const MONTHS_NOM = [
    "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
  ];
  const MONTHS_GEN = [
    "января", "февраля", "марта", "апреля", "мая", "июня",
    "июля", "августа", "сентября", "октября", "ноября", "декабря"
  ];
  const WEEKDAYS_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  const WEEKDAYS_CAL = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function toDateKey(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function parseDateKey(key) {
    if (!key || typeof key !== "string") return null;
    const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function addDays(baseDate, days) {
    return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
  }

  function todayDate() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function todayKey() {
    return toDateKey(todayDate());
  }

  function tomorrowKey() {
    return toDateKey(addDays(todayDate(), 1));
  }

  function weekendKey() {
    const t = todayDate();
    const day = t.getDay(); // 0=Вс..6=Сб
    let diff = (6 - day + 7) % 7;
    if (diff === 0) diff = 7;
    return toDateKey(addDays(t, diff));
  }

  function nextMondayKey() {
    const t = todayDate();
    const day = t.getDay();
    let diff = (1 - day + 7) % 7;
    if (diff === 0) diff = 7;
    return toDateKey(addDays(t, diff));
  }

  function weekdayShort(key) {
    const d = parseDateKey(key);
    return d ? WEEKDAYS_SHORT[d.getDay()] : "";
  }

  function formatShortDate(key) {
    const d = parseDateKey(key);
    if (!d) return "";
    const nowYear = new Date().getFullYear();
    const base = `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
    return d.getFullYear() === nowYear ? base : `${base} ${d.getFullYear()}`;
  }

  function formatFullDate(key) {
    const d = parseDateKey(key);
    if (!d) return "";
    return `${WEEKDAYS_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
  }

  function isOverdue(key) {
    if (!key) return false;
    return key < todayKey();
  }

  function isToday(key) {
    if (!key) return false;
    return key === todayKey();
  }

  function isDueTodayOrOverdue(key) {
    if (!key) return false;
    return key <= todayKey();
  }

  function getDueInfo(key, isDone = false) {
    const d = parseDateKey(key);
    if (!d) {
      return { state: "none", label: "", fullLabel: "" };
    }

    const t = todayDate();
    const diffDays = Math.round((d.getTime() - t.getTime()) / 86400000);
    const full = formatFullDate(key);

    if (diffDays < 0) {
      const label = diffDays === -1 ? "Вчера" : formatShortDate(key);
      return {
        state: isDone ? "done" : "overdue",
        label,
        fullLabel: isDone ? `Срок: ${full}` : `Просрочено · ${full}`
      };
    }

    if (diffDays === 0) {
      return {
        state: isDone ? "done" : "today",
        label: "Сегодня",
        fullLabel: `Сегодня · ${full}`
      };
    }

    if (diffDays === 1) {
      return {
        state: isDone ? "done" : "tomorrow",
        label: "Завтра",
        fullLabel: `Завтра · ${full}`
      };
    }

    const label = diffDays <= 6
      ? `${WEEKDAYS_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`
      : formatShortDate(key);

    return {
      state: isDone ? "done" : "upcoming",
      label,
      fullLabel: `Срок: ${full}`
    };
  }

  return {
    MONTHS_NOM,
    WEEKDAYS_CAL,
    toDateKey,
    parseDateKey,
    addDays,
    todayDate,
    todayKey,
    tomorrowKey,
    weekendKey,
    nextMondayKey,
    weekdayShort,
    formatShortDate,
    formatFullDate,
    isOverdue,
    isToday,
    isDueTodayOrOverdue,
    getDueInfo
  };
})();

window.DatePickerUI = (() => {
  let ctx = null;
  let state = {
    open: false,
    mode: null,      // "composer" | "todo"
    todoId: null,
    anchorEl: null,
    viewYear: new Date().getFullYear(),
    viewMonth: new Date().getMonth()
  };

  const els = {};

  function cacheElements() {
    els.popover = document.getElementById("date-popover");
    els.presets = document.getElementById("date-popover-presets");
    els.monthLabel = document.getElementById("date-cal-month");
    els.prevBtn = document.getElementById("date-cal-prev");
    els.nextBtn = document.getElementById("date-cal-next");
    els.grid = document.getElementById("date-cal-grid");
    els.clearBtn = document.getElementById("date-popover-clear");
    els.composerDueWrap = document.getElementById("composer-due-wrap");
  }

  function getSelectedKey() {
    if (state.mode === "composer") {
      return ctx?.getComposerDueDate() || null;
    }
    if (state.mode === "todo" && state.todoId) {
      const todo = ctx?.getTodos().find((t) => t.id === state.todoId);
      return todo?.due_date || null;
    }
    return null;
  }

  function resolveAnchor() {
    if (state.anchorEl && state.anchorEl.isConnected) return state.anchorEl;
    if (state.mode === "composer" && els.composerDueWrap?.isConnected) {
      state.anchorEl = els.composerDueWrap;
      return state.anchorEl;
    }
    if (state.mode === "todo" && state.todoId) {
      const card = document.querySelector(`.todo-item[data-id="${CSS.escape(state.todoId)}"]`);
      const fallback = card?.querySelector(".todo-due-pill, .due-btn");
      if (fallback) {
        state.anchorEl = fallback;
        return fallback;
      }
    }
    return null;
  }

  function positionPopover() {
    const pop = els.popover;
    const anchor = resolveAnchor();
    if (!pop || !anchor || !state.open) return;

    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(268, vw - 24);
    pop.style.width = `${popW}px`;

    const popH = pop.offsetHeight || 340;
    const margin = 8;

    let left = rect.left;
    if (left + popW > vw - 12) {
      left = Math.max(12, rect.right - popW);
    }
    if (left < 12) left = 12;

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    let top;
    if (spaceBelow >= popH || spaceBelow >= spaceAbove) {
      top = Math.min(rect.bottom + margin, vh - popH - 12);
    } else {
      top = Math.max(12, rect.top - popH - margin);
    }

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function renderPresets() {
    if (!els.presets) return;
    const DS = window.DateService;
    const selected = getSelectedKey();

    const tKey = DS.todayKey();
    const tomKey = DS.tomorrowKey();
    const wkKey = DS.weekendKey();
    const monKey = DS.nextMondayKey();

    const items = [
      {
        key: tKey,
        label: "Сегодня",
        hint: DS.weekdayShort(tKey),
        tone: "today",
        icon: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`
      },
      {
        key: tomKey,
        label: "Завтра",
        hint: DS.weekdayShort(tomKey),
        tone: "tomorrow",
        icon: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4M5.2 6.2l2.8 2.8M2 14h20M18.8 6.2l-2.8 2.8M6 18h12"/></svg>`
      },
      {
        key: wkKey,
        label: "На выходных",
        hint: DS.formatShortDate(wkKey),
        tone: "upcoming",
        icon: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`
      },
      {
        key: monKey,
        label: "След. неделя",
        hint: DS.formatShortDate(monKey),
        tone: "upcoming",
        icon: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`
      }
    ];

    els.presets.innerHTML = items.map((it) => `
      <button class="date-preset-btn tone-${it.tone} ${selected === it.key ? "selected" : ""}" data-date-key="${it.key}" type="button">
        <span class="date-preset-left">
          <span class="date-preset-icon">${it.icon}</span>
          <span>${it.label}</span>
        </span>
        <span class="date-preset-hint">${it.hint}</span>
      </button>
    `).join("");
  }

  function renderCalendar() {
    if (!els.grid || !els.monthLabel) return;
    const DS = window.DateService;
    const selected = getSelectedKey();
    const tKey = DS.todayKey();

    els.monthLabel.textContent = `${DS.MONTHS_NOM[state.viewMonth]} ${state.viewYear}`;

    const firstDay = new Date(state.viewYear, state.viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();

    let html = DS.WEEKDAYS_CAL.map((w) => `<span class="date-cal-dow">${w}</span>`).join("");

    for (let i = 0; i < startOffset; i++) {
      html += `<span class="date-cal-empty"></span>`;
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const key = DS.toDateKey(new Date(state.viewYear, state.viewMonth, day));
      const isToday = key === tKey;
      const isSelected = key === selected;
      const isPast = key < tKey;
      const cls = [
        "date-cal-day",
        isToday ? "is-today" : "",
        isSelected ? "is-selected" : "",
        isPast ? "is-past" : ""
      ].filter(Boolean).join(" ");
      html += `<button class="${cls}" data-date-key="${key}" type="button">${day}</button>`;
    }

    els.grid.innerHTML = html;
  }

  function renderPopover() {
    if (!state.open) return;
    renderPresets();
    renderCalendar();
    if (els.clearBtn) {
      els.clearBtn.classList.toggle("hidden", !getSelectedKey());
    }
    positionPopover();
  }

  async function applyDate(dateKey) {
    if (state.mode === "composer") {
      ctx?.setComposerDueDate(dateKey, true);
    } else if (state.mode === "todo" && state.todoId) {
      await ctx?.onUpdateTodoDueDate(state.todoId, dateKey);
    }
    closePopover();
  }

  function openPopover({ mode, todoId = null, anchorEl }) {
    window.TagUI?.closePopover();
    window.TagUI?.closeHashtagSuggest();

    if (
      state.open &&
      state.mode === mode &&
      state.todoId === todoId &&
      state.anchorEl === anchorEl
    ) {
      closePopover();
      return;
    }

    state.open = true;
    state.mode = mode;
    state.todoId = todoId;
    state.anchorEl = anchorEl;

    const currentKey = getSelectedKey();
    const focusDate = window.DateService.parseDateKey(currentKey) || window.DateService.todayDate();
    state.viewYear = focusDate.getFullYear();
    state.viewMonth = focusDate.getMonth();

    els.popover?.classList.remove("hidden");
    renderPopover();
  }

  function closePopover() {
    if (!state.open) return;
    state.open = false;
    state.anchorEl = null;
    els.popover?.classList.add("hidden");
  }

  function renderComposerDueButton() {
    if (!els.composerDueWrap) return;
    const dueKey = ctx?.getComposerDueDate() || null;
    const calSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;

    if (!dueKey) {
      els.composerDueWrap.innerHTML = `
        <button class="composer-tag-btn composer-due-btn" id="composer-due-btn" title="Указать срок выполнения" type="button">
          ${calSvg}
          <span>Срок</span>
        </button>
      `;
    } else {
      const info = window.DateService.getDueInfo(dueKey, false);
      els.composerDueWrap.innerHTML = `
        <div class="composer-due-chip state-${info.state}">
          <button class="composer-due-chip-main" id="composer-due-btn" title="${window.TagService.escapeHtml(info.fullLabel)}" type="button">
            ${calSvg}
            <span>${window.TagService.escapeHtml(info.label)}</span>
          </button>
          <button class="composer-due-chip-clear" id="composer-due-clear" title="Убрать срок" type="button" aria-label="Убрать срок">
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          </button>
        </div>
      `;
    }

    const triggerBtn = els.composerDueWrap.querySelector("#composer-due-btn");
    triggerBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      openPopover({ mode: "composer", anchorEl: triggerBtn });
    });

    const clearChipBtn = els.composerDueWrap.querySelector("#composer-due-clear");
    clearChipBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      closePopover();
      ctx?.setComposerDueDate(null, true);
    });
  }

  function init(context) {
    ctx = context;
    cacheElements();

    els.popover?.addEventListener("click", (e) => e.stopPropagation());

    els.presets?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-date-key]");
      if (!btn) return;
      applyDate(btn.dataset.dateKey);
    });

    els.grid?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-date-key]");
      if (!btn) return;
      applyDate(btn.dataset.dateKey);
    });

    els.prevBtn?.addEventListener("click", () => {
      state.viewMonth--;
      if (state.viewMonth < 0) {
        state.viewMonth = 11;
        state.viewYear--;
      }
      renderCalendar();
      positionPopover();
    });

    els.nextBtn?.addEventListener("click", () => {
      state.viewMonth++;
      if (state.viewMonth > 11) {
        state.viewMonth = 0;
        state.viewYear++;
      }
      renderCalendar();
      positionPopover();
    });

    els.clearBtn?.addEventListener("click", () => applyDate(null));

    document.addEventListener("click", (e) => {
      if (!state.open) return;
      if (els.popover?.contains(e.target)) return;
      if (state.anchorEl?.contains(e.target)) return;
      closePopover();
    });

    window.addEventListener("resize", () => {
      if (state.open) positionPopover();
    });

    window.addEventListener("scroll", () => {
      if (state.open) positionPopover();
    }, true);

    renderComposerDueButton();
  }

  return {
    init,
    openPopover,
    closePopover,
    renderComposerDueButton
  };
})();
