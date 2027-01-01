// ==========================================
// МОДУЛЬ СРОКОВ И ВРЕМЕНИ (DateService + DatePickerUI — v1.11.0)
// Работа с YYYY-MM-DD + HH:MM, заголовки дневных секций,
// плавающий мини-календарь с выбором времени и снятием даты повторным кликом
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

  function normalizeTime(value) {
    if (!value || typeof value !== "string") return null;
    const m = value.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
    return `${pad2(hh)}:${pad2(mm)}`;
  }

  function toDateKey(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function isoToDateKey(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return toDateKey(d);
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

  // Заголовок вертикальной дневной секции в списке задач
  function formatDaySectionLabel(key) {
    const d = parseDateKey(key);
    if (!d) return { label: "Без даты", sub: "", tone: "default" };

    const t = todayDate();
    const diffDays = Math.round((d.getTime() - t.getTime()) / 86400000);
    const shortPart = `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
    const longPart = d.getFullYear() === t.getFullYear()
      ? `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`
      : `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
    const dow = WEEKDAYS_SHORT[d.getDay()];

    if (diffDays === 0) {
      return { label: "Сегодня", sub: `${dow}, ${shortPart}`, tone: "today" };
    }
    if (diffDays === -1) {
      return { label: "Вчера", sub: `${dow}, ${shortPart}`, tone: "yesterday" };
    }
    if (diffDays === 1) {
      return { label: "Завтра", sub: `${dow}, ${shortPart}`, tone: "tomorrow" };
    }
    if (diffDays > 1 && diffDays <= 6) {
      return { label: `${dow}, ${shortPart}`, sub: "", tone: "upcoming" };
    }
    return { label: longPart, sub: dow, tone: "default" };
  }

  function nowTimeStr() {
    const now = new Date();
    return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  }

  function getOverdueMode() {
    const mode = window.UserPrefs?.get?.("overdueMode");
    if (mode === "time" || mode === "soft" || mode === "date") return mode;
    return "soft";
  }

  function isTimePassedToday(key, dueTime = null) {
    if (!key || key !== todayKey()) return false;
    const clean = normalizeTime(dueTime);
    return Boolean(clean && clean < nowTimeStr());
  }

  function isOverdue(key, dueTime = null, modeOverride = null) {
    if (!key) return false;
    const tKey = todayKey();
    if (key < tKey) return true;
    if (key > tKey) return false;
    const mode = modeOverride || getOverdueMode();
    if (mode !== "time") return false;
    return isTimePassedToday(key, dueTime);
  }

  function isToday(key) {
    if (!key) return false;
    return key === todayKey();
  }

  function isDueTodayOrOverdue(key) {
    if (!key) return false;
    return key <= todayKey();
  }

  function getDueInfo(key, isDone = false, dueTime = null) {
    const d = parseDateKey(key);
    const cleanTime = normalizeTime(dueTime);
    if (!d) {
      return { state: "none", label: "", dateLabel: "", time: null, fullLabel: "" };
    }

    const t = todayDate();
    const diffDays = Math.round((d.getTime() - t.getTime()) / 86400000);
    const full = cleanTime ? `${formatFullDate(key)} в ${cleanTime}` : formatFullDate(key);
    const withTime = (base) => (cleanTime ? `${base}, ${cleanTime}` : base);

    if (diffDays < 0) {
      const dateLabel = diffDays === -1 ? "Вчера" : formatShortDate(key);
      return {
        state: isDone ? "done" : "overdue",
        dateLabel,
        time: cleanTime,
        label: withTime(dateLabel),
        fullLabel: isDone ? `Срок: ${full}` : `Просрочено · ${full}`
      };
    }

    if (diffDays === 0) {
      const dateLabel = "Сегодня";
      const mode = getOverdueMode();
      const passed = !isDone && isTimePassedToday(key, cleanTime);
      let state = "today";
      let fullLabel = `Сегодня · ${full}`;
      if (isDone) {
        state = "done";
      } else if (passed && mode === "time") {
        state = "overdue";
        fullLabel = `Просрочено · ${full}`;
      } else if (passed && mode === "soft") {
        state = "due-warn";
        fullLabel = `Время вышло · ${full}`;
      }
      return {
        state,
        dateLabel,
        time: cleanTime,
        label: withTime(dateLabel),
        fullLabel
      };
    }

    if (diffDays === 1) {
      const dateLabel = "Завтра";
      return {
        state: isDone ? "done" : "tomorrow",
        dateLabel,
        time: cleanTime,
        label: withTime(dateLabel),
        fullLabel: `Завтра · ${full}`
      };
    }

    const dateLabel = diffDays <= 6
      ? `${WEEKDAYS_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`
      : formatShortDate(key);

    return {
      state: isDone ? "done" : "upcoming",
      dateLabel,
      time: cleanTime,
      label: withTime(dateLabel),
      fullLabel: `Срок: ${full}`
    };
  }

  return {
    MONTHS_NOM,
    WEEKDAYS_CAL,
    normalizeTime,
    toDateKey,
    isoToDateKey,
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
    formatDaySectionLabel,
    nowTimeStr,
    getOverdueMode,
    isTimePassedToday,
    isOverdue,
    isToday,
    isDueTodayOrOverdue,
    getDueInfo
  };
})();

window.DatePickerUI = (() => {
  const QUICK_TIMES = ["09:00", "13:00", "18:00", "21:00"];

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
    els.timeInput = document.getElementById("date-time-input");
    els.timeClearBtn = document.getElementById("date-time-clear");
    els.timePresets = document.getElementById("date-time-presets");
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

  function getSelectedTime() {
    if (state.mode === "composer") {
      return ctx?.getComposerDueTime?.() || null;
    }
    if (state.mode === "todo" && state.todoId) {
      const todo = ctx?.getTodos().find((t) => t.id === state.todoId);
      return todo?.due_time || null;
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
      const fallback = card?.querySelector(".todo-due-pill, .settings-btn");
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
    const popW = Math.min(282, vw - 24);
    pop.style.width = `${popW}px`;

    const popH = pop.offsetHeight || 420;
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
      top = Math.min(rect.bottom + margin, Math.max(12, vh - popH - 12));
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

    els.presets.innerHTML = items.map((it) => {
      const isSelected = selected === it.key;
      return `
        <button class="date-preset-btn tone-${it.tone} ${isSelected ? "selected" : ""}" data-date-key="${it.key}" type="button" title="${isSelected ? "Нажмите ещё раз, чтобы убрать срок" : ""}">
          <span class="date-preset-left">
            <span class="date-preset-icon">${it.icon}</span>
            <span>${it.label}</span>
          </span>
          <span class="date-preset-hint">${isSelected ? "убрать" : it.hint}</span>
        </button>
      `;
    }).join("");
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
      html += `<button class="${cls}" data-date-key="${key}" type="button" title="${isSelected ? "Нажмите ещё раз, чтобы убрать срок" : ""}">${day}</button>`;
    }

    els.grid.innerHTML = html;
  }

  function renderTimeSection() {
    const selectedTime = getSelectedTime() || "";
    if (els.timeInput && els.timeInput.value !== selectedTime) {
      els.timeInput.value = selectedTime;
    }
    if (els.timeClearBtn) {
      els.timeClearBtn.classList.toggle("hidden", !selectedTime);
    }
    if (els.timePresets) {
      els.timePresets.innerHTML = QUICK_TIMES.map((t) => `
        <button class="date-time-chip ${selectedTime === t ? "active" : ""}" data-time-val="${t}" type="button">${t}</button>
      `).join("");
    }
  }

  function renderPopover() {
    if (!state.open) return;
    renderPresets();
    renderCalendar();
    renderTimeSection();
    if (els.clearBtn) {
      els.clearBtn.classList.toggle("hidden", !getSelectedKey());
    }
    positionPopover();
  }

  async function commitDue(dateKey, dueTime, shouldClose = false) {
    const cleanDate = dateKey || null;
    const cleanTime = cleanDate ? window.DateService.normalizeTime(dueTime) : null;

    if (state.mode === "composer") {
      ctx?.setComposerDueDate(cleanDate, true, cleanTime);
    } else if (state.mode === "todo" && state.todoId) {
      await ctx?.onUpdateTodoDueDate(state.todoId, cleanDate, cleanTime);
    }

    if (shouldClose) {
      closePopover();
    } else if (state.open) {
      renderPopover();
    }
  }

  // Повторный клик по уже выбранной дате сразу снимает срок (кнопка «Убрать срок» тоже работает)
  async function applyDate(dateKey, allowToggleOff = true) {
    const currentKey = getSelectedKey();
    const currentTime = getSelectedTime();
    if (allowToggleOff && dateKey && dateKey === currentKey) {
      await commitDue(null, null, true);
      return;
    }
    await commitDue(dateKey, dateKey ? currentTime : null, true);
  }

  async function applyTime(timeVal) {
    const cleanTime = window.DateService.normalizeTime(timeVal);
    let dateKey = getSelectedKey();
    // Если время выбрано без даты — автоматически ставим «Сегодня»
    if (cleanTime && !dateKey) {
      dateKey = window.DateService.todayKey();
    }
    await commitDue(dateKey, cleanTime, false);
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
    const dueTime = ctx?.getComposerDueTime?.() || null;
    const calSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;

    if (!dueKey) {
      els.composerDueWrap.innerHTML = `
        <button class="composer-tag-btn composer-due-btn" id="composer-due-btn" title="Указать срок и время" type="button">
          ${calSvg}
          <span>Срок</span>
        </button>
      `;
    } else {
      const info = window.DateService.getDueInfo(dueKey, false, dueTime);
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
      ctx?.setComposerDueDate(null, true, null);
    });
  }

  function init(context) {
    ctx = context;
    cacheElements();

    els.popover?.addEventListener("click", (e) => e.stopPropagation());

    els.presets?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-date-key]");
      if (!btn) return;
      applyDate(btn.dataset.dateKey, true);
    });

    els.grid?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-date-key]");
      if (!btn) return;
      applyDate(btn.dataset.dateKey, true);
    });

    els.timeInput?.addEventListener("change", (e) => {
      applyTime(e.target.value || null);
    });

    els.timeClearBtn?.addEventListener("click", () => {
      applyTime(null);
    });

    els.timePresets?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-time-val]");
      if (!btn) return;
      const val = btn.dataset.timeVal;
      const current = getSelectedTime();
      applyTime(current === val ? null : val);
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

    els.clearBtn?.addEventListener("click", () => applyDate(null, false));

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
