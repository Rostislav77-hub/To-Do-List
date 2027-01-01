// ==========================================
// МОДУЛЬ ДОСКИ ПО ДНЯМ (BoardUI — стиль Todoist)
// Открытые колонки без тяжёлых рамок, лента на 14 дней с переходом
// на любые недели/месяцы, выбор месяца, < | Сегодня | >,
// Drag & Drop между днями, быстрое добавление с тегами/приоритетами
// и живыми подсказками при вводе # и !
// ==========================================
window.BoardUI = (() => {
  const STORAGE_KEY = "upcoming_view_mode";
  const BASE_DAYS = 14;
  const MAX_DAYS = 42;

  const MONTHS_NOM = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  const MONTHS_GEN = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const WEEKDAYS_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  const WEEKDAYS_FULL = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
  const CAL_DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

  const FLAG_OUTLINE_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4"/></svg>`;
  const FLAG_FILLED_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4" fill="currentColor" fill-opacity="0.28"/></svg>`;
  const TAG_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9 2H3a1 1 0 00-1 1v6l6 6 6-6-5-7z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5.5" cy="6.5" r="1" fill="currentColor"/></svg>`;
  const CLEAR_SVG = `<svg width="10" height="10" viewBox="0 0 15 15" fill="none" aria-hidden="true"><path d="M3 3l9 9M12 3l-9 9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
  const MONTHS_SHORT = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];
  const HOLIDAY_DOT_HTML = `<span class="holiday-dot" aria-hidden="true"></span>`;

  let ctx = null;
  let mode = readSavedMode(); // "board" | "list" | "month"
  let windowStartKey = null; // YYYY-MM-DD (по умолчанию сегодня)
  let daysCount = BASE_DAYS;
  let needsInitialScroll = true;

  // Состояние открытой мини-формы быстрого добавления в колонке
  let activeAddDateKey = null;
  let quickPriority = null;
  let quickTagIds = [];
  let quickSuggestState = null; // { kind: 'tag' | 'priority', startIdx, endIdx, items, activeIdx }
  let isSubmittingQuick = false;
  let outsideTapStart = null;

  // Состояние мини-календаря перехода по дате
  let jumpCalYear = new Date().getFullYear();
  let jumpCalMonth = new Date().getMonth();

  // Состояние Drag & Drop между колонками (ПК)
  let dragTodoId = null;
  let lastDragEndAt = 0;
  let dragSourceDate = null;

  // DOM-элементы
  let viewBarEl = null;
  let boardRootEl = null;
  let trackEl = null;
  let monthTriggerBtn = null;
  let monthLabelEl = null;
  let jumpPopoverEl = null;
  let navControlsEl = null;
  let scrollPrevBtn = null;
  let scrollNextBtn = null;
  let jumpTodayBtn = null;
  let modeBtns = [];

  function readSavedMode() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "list" || saved === "board" || saved === "month") return saved;
    } catch (_) {
      // ignore storage errors
    }
    return "board";
  }

  function saveMode(nextMode) {
    try {
      localStorage.setItem(STORAGE_KEY, nextMode);
    } catch (_) {
      // ignore storage errors
    }
  }

  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(key) {
    if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return getTodayDate();
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function getTodayDate() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function getTodayKey() {
    return window.DateService?.todayKey?.() || toDateKey(getTodayDate());
  }

  function addDays(baseDate, offset) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
    d.setDate(d.getDate() + offset);
    return d;
  }

  function getCurrentWeekStartKey() {
    const today = getTodayDate();
    const offsetFromMon = (today.getDay() + 6) % 7; // Пн = 0, Вс = 6
    return toDateKey(addDays(today, -offsetFromMon));
  }

  function ensureWindowStart() {
    const todayKey = getTodayKey();
    if (!windowStartKey || windowStartKey < todayKey) {
      windowStartKey = todayKey;
    }
    return windowStartKey;
  }

  function getMode() {
    return mode;
  }

  function isBoardActive(status) {
    return status === "upcoming" && mode === "board";
  }

  function isMonthActive(status) {
    return status === "upcoming" && mode === "month";
  }

  function setMode(nextMode, silent = false) {
    const clean = (nextMode === "list" || nextMode === "month") ? nextMode : "board";
    if (clean === mode && !silent) return;
    mode = clean;
    saveMode(clean);
    if (clean !== "board") {
      activeAddDateKey = null;
    }
    if (clean !== "month") {
      window.CalendarUI?.closeQuickAdd?.(false);
    }
    closeJumpPopover();
    syncControlsUI();
    if (!silent) {
      ctx?.onRequestRender?.();
    }
  }

  function syncControlsUI(status = null) {
    const currentStatus = status ?? ctx?.getStatus?.() ?? "active";
    const isTasksPage = ctx?.getActivePage ? ctx.getActivePage() === "tasks" : true;
    const isUpcoming = isTasksPage && currentStatus === "upcoming";
    const boardOn = isUpcoming && mode === "board";
    const monthOn = isUpcoming && mode === "month";
    const visualOn = boardOn || monthOn;

    viewBarEl?.classList.toggle("hidden", !isUpcoming);
    navControlsEl?.classList.toggle("hidden", !visualOn);
    monthTriggerBtn?.classList.toggle("hidden", !visualOn);
    document.getElementById("cal-side-toggle")?.classList.toggle("hidden", !monthOn);
    document.body.classList.toggle("is-board-view", boardOn);
    document.body.classList.toggle("is-month-view", monthOn);

    modeBtns.forEach((btn) => {
      const active = btn.dataset.upcomingView === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function updateNavState({ label, prevDisabled = false, isViewingToday = true } = {}) {
    if (monthLabelEl && typeof label === "string") {
      monthLabelEl.textContent = label;
    }
    if (scrollPrevBtn) {
      scrollPrevBtn.disabled = Boolean(prevDisabled);
    }
    if (scrollNextBtn) {
      scrollNextBtn.disabled = false;
    }
    if (jumpTodayBtn) {
      jumpTodayBtn.classList.toggle("is-away", !isViewingToday);
    }
  }

  // ==========================================
  // НАВИГАЦИЯ ПО ВРЕМЕНИ (< | СЕГОДНЯ | > И ВЫБОР МЕСЯЦА)
  // ==========================================
  function updateVisibleMonthLabel() {
    if (!monthLabelEl || !trackEl) return;
    const dayCols = Array.from(trackEl.querySelectorAll('.board-col[data-col-kind="day"], .board-col[data-col-kind="past-day"]'));
    if (!dayCols.length) {
      const d = parseDateKey(ensureWindowStart());
      monthLabelEl.textContent = `${MONTHS_NOM[d.getMonth()]} ${d.getFullYear()}`;
      return;
    }

    const scrollLeft = trackEl.scrollLeft;
    let leadCol = dayCols[0];
    for (const col of dayCols) {
      if (col.offsetLeft + col.offsetWidth * 0.45 >= scrollLeft) {
        leadCol = col;
        break;
      }
    }

    const d = parseDateKey(leadCol.dataset.date);
    monthLabelEl.textContent = `${MONTHS_NOM[d.getMonth()]} ${d.getFullYear()}`;
  }

  function syncNavButtons() {
    if (!trackEl) return;
    const todayKey = getTodayKey();
    const startKey = ensureWindowStart();
    const atLeftEdge = trackEl.scrollLeft <= 4;

    if (scrollPrevBtn) {
      scrollPrevBtn.disabled = atLeftEdge && startKey <= todayKey;
    }
    if (scrollNextBtn) {
      scrollNextBtn.disabled = false;
    }

    if (jumpTodayBtn) {
      const todayCol = trackEl.querySelector('.board-col[data-is-today="true"]');
      let isViewingToday = false;
      if (todayCol && startKey === todayKey) {
        const colLeft = todayCol.offsetLeft;
        const visibleLeft = trackEl.scrollLeft;
        const visibleRight = visibleLeft + trackEl.clientWidth;
        isViewingToday = colLeft >= visibleLeft - 24 && colLeft < visibleRight - 80;
      }
      jumpTodayBtn.classList.toggle("is-away", !isViewingToday);
    }

    updateVisibleMonthLabel();
  }

  function navigateBoard(direction) {
    if (!trackEl) return;
    const col = trackEl.querySelector(".board-col");
    const step = col ? (col.offsetWidth + 18) * 2 : 560;
    const maxScroll = Math.max(0, trackEl.scrollWidth - trackEl.clientWidth);

    if (direction < 0) {
      if (trackEl.scrollLeft > 12) {
        trackEl.scrollBy({ left: -step, behavior: "smooth" });
      } else {
        const todayKey = getTodayKey();
        const curStart = parseDateKey(ensureWindowStart());
        const prevStart = addDays(curStart, -7);
        const prevKey = toDateKey(prevStart);
        windowStartKey = prevKey < todayKey ? todayKey : prevKey;
        daysCount = BASE_DAYS;
        ctx?.onRequestRender?.();
        requestAnimationFrame(() => {
          trackEl?.scrollTo({ left: 0, behavior: "smooth" });
        });
      }
      return;
    }

    if (trackEl.scrollLeft < maxScroll - 24) {
      trackEl.scrollBy({ left: step, behavior: "smooth" });
    } else {
      // Достигли правого края — плавно подгружаем ещё неделю вперёд или сдвигаем окно
      if (daysCount + 7 <= MAX_DAYS) {
        daysCount += 7;
        ctx?.onRequestRender?.();
        requestAnimationFrame(() => {
          trackEl?.scrollBy({ left: step, behavior: "smooth" });
        });
      } else {
        const nextStart = addDays(parseDateKey(ensureWindowStart()), 7);
        windowStartKey = toDateKey(nextStart);
        daysCount = BASE_DAYS;
        ctx?.onRequestRender?.();
        requestAnimationFrame(() => {
          trackEl?.scrollTo({ left: 0, behavior: "smooth" });
        });
      }
    }
  }

  function jumpToDate(targetKey) {
    closeJumpPopover();
    if (mode === "month") {
      window.CalendarUI?.jumpToDate?.(targetKey);
      return;
    }

    const todayKey = getTodayKey();
    const weekStartKey = getCurrentWeekStartKey();
    const safeKey = !targetKey || targetKey < weekStartKey ? todayKey : targetKey;

    // Если дата уже в текущем окне — просто плавно прокручиваем к ней
    const existingCol = trackEl?.querySelector(`.board-col[data-date="${CSS.escape(safeKey)}"]`);
    if (existingCol && trackEl) {
      trackEl.scrollTo({ left: Math.max(0, existingCol.offsetLeft - 4), behavior: "smooth" });
      return;
    }

    windowStartKey = safeKey < todayKey ? todayKey : safeKey;
    needsInitialScroll = false;
    daysCount = BASE_DAYS;
    ctx?.onRequestRender?.();
    requestAnimationFrame(() => {
      const col = trackEl?.querySelector(`.board-col[data-date="${CSS.escape(safeKey)}"]`);
      if (col && trackEl) {
        trackEl.scrollTo({ left: Math.max(0, col.offsetLeft - 4), behavior: "smooth" });
      } else {
        trackEl?.scrollTo({ left: 0, behavior: "smooth" });
      }
    });
  }

  function openDateInBoard(targetKey) {
    const todayKey = getTodayKey();
    const weekStartKey = getCurrentWeekStartKey();
    const safeKey = !targetKey || targetKey < weekStartKey ? todayKey : targetKey;
    mode = "board";
    saveMode("board");
    window.CalendarUI?.closeQuickAdd?.(false);
    closeJumpPopover();
    windowStartKey = safeKey < todayKey ? todayKey : safeKey;
    daysCount = BASE_DAYS;
    needsInitialScroll = false;
    syncControlsUI();
    ctx?.onRequestRender?.();
    requestAnimationFrame(() => {
      const col = trackEl?.querySelector(`.board-col[data-date="${CSS.escape(safeKey)}"]`);
      if (col && trackEl) {
        trackEl.scrollTo({ left: Math.max(0, col.offsetLeft - 4), behavior: "smooth" });
      } else {
        trackEl?.scrollTo({ left: 0, behavior: "smooth" });
      }
    });
  }

  function scrollToToday() {
    const todayKey = getTodayKey();
    if (ensureWindowStart() !== todayKey) {
      windowStartKey = todayKey;
      daysCount = BASE_DAYS;
      ctx?.onRequestRender?.();
    }
    requestAnimationFrame(() => {
      const todayCol = trackEl?.querySelector('.board-col[data-is-today="true"]');
      if (todayCol && trackEl) {
        trackEl.scrollTo({ left: Math.max(0, todayCol.offsetLeft - 4), behavior: "smooth" });
      } else {
        trackEl?.scrollTo({ left: 0, behavior: "smooth" });
      }
    });
  }

  // ==========================================
  // ПОПОВЕР БЫСТРОГО ПЕРЕХОДА К МЕСЯЦУ / ДАТЕ
  // ==========================================
  function closeJumpPopover() {
    jumpPopoverEl?.classList.add("hidden");
    monthTriggerBtn?.classList.remove("is-open");
  }

  function isJumpPopoverOpen() {
    return Boolean(jumpPopoverEl && !jumpPopoverEl.classList.contains("hidden"));
  }

  function positionJumpPopover() {
    if (!jumpPopoverEl || !monthTriggerBtn) return;
    const rect = monthTriggerBtn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(276, vw - 16);

    jumpPopoverEl.style.width = `${width}px`;
    jumpPopoverEl.style.visibility = "hidden";
    jumpPopoverEl.classList.remove("hidden");

    const popHeight = jumpPopoverEl.offsetHeight || 310;
    let left = rect.left;
    if (left + width > vw - 10) left = Math.max(10, vw - width - 10);
    if (left < 10) left = 10;

    let top = rect.bottom + 6;
    if (top + popHeight > vh - 10) {
      top = Math.max(10, rect.top - popHeight - 6);
    }

    jumpPopoverEl.style.left = `${Math.round(left)}px`;
    jumpPopoverEl.style.top = `${Math.round(top)}px`;
    jumpPopoverEl.style.visibility = "visible";
  }

  function renderMonthYearPicker() {
    if (!jumpPopoverEl) return;
    const today = getTodayDate();
    const curYear = today.getFullYear();
    const curMonth = today.getMonth();
    const viewState = window.CalendarUI?.getViewMonthYear?.() || { year: curYear, month: curMonth };

    // Месяцы выбранного года, в которых есть активные задачи
    const monthsWithTasks = new Set();
    const yearPrefix = `${jumpCalYear}-`;
    (ctx?.getTodos?.() || []).forEach((t) => {
      if (!t.done && t.due_date && t.due_date.startsWith(yearPrefix)) {
        const mIdx = Number(t.due_date.slice(5, 7)) - 1;
        if (mIdx >= 0 && mIdx <= 11) monthsWithTasks.add(mIdx);
      }
    });

    const gridHtml = MONTHS_SHORT.map((label, mIdx) => {
      const isCurrentReal = jumpCalYear === curYear && mIdx === curMonth;
      const isActiveView = jumpCalYear === viewState.year && mIdx === viewState.month;
      const hasDot = monthsWithTasks.has(mIdx);
      return `
        <button
          class="month-pick-btn ${isCurrentReal ? "is-today" : ""} ${isActiveView ? "is-selected" : ""} ${hasDot ? "has-dot" : ""}"
          data-pick-month="${mIdx}"
          type="button"
        >${label}</button>
      `;
    }).join("");

    const isViewingCurrentMonth = viewState.year === curYear && viewState.month === curMonth;

    jumpPopoverEl.innerHTML = `
      <div class="date-cal-head month-pick-head">
        <button class="date-cal-nav" id="board-jump-prev-year" type="button" aria-label="Предыдущий год">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span class="date-cal-month">${jumpCalYear}</span>
        <button class="date-cal-nav" id="board-jump-next-year" type="button" aria-label="Следующий год">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>
      <div class="month-pick-grid">${gridHtml}</div>
      ${isViewingCurrentMonth ? "" : `
        <div class="date-popover-divider"></div>
        <div class="month-pick-foot">
          <button class="month-pick-today" id="board-jump-cur-month" type="button">Текущий месяц</button>
        </div>
      `}
    `;

    jumpPopoverEl.querySelector("#board-jump-prev-year")?.addEventListener("click", (e) => {
      e.stopPropagation();
      jumpCalYear -= 1;
      renderMonthYearPicker();
    });

    jumpPopoverEl.querySelector("#board-jump-next-year")?.addEventListener("click", (e) => {
      e.stopPropagation();
      jumpCalYear += 1;
      renderMonthYearPicker();
    });

    jumpPopoverEl.querySelector("#board-jump-cur-month")?.addEventListener("click", (e) => {
      e.stopPropagation();
      closeJumpPopover();
      window.CalendarUI?.goToToday?.();
    });

    jumpPopoverEl.querySelectorAll("[data-pick-month]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const mIdx = Number(btn.dataset.pickMonth);
        closeJumpPopover();
        window.CalendarUI?.jumpToMonth?.(jumpCalYear, mIdx);
      });
    });
  }

  function renderJumpPopover() {
    if (!jumpPopoverEl) return;
    if (mode === "month") {
      renderMonthYearPicker();
      return;
    }
    const today = getTodayDate();
    const todayKey = getTodayKey();
    const nextWeekKey = toDateKey(addDays(today, 7));
    const inTwoWeeksKey = toDateKey(addDays(today, 14));
    const nextMonthDate = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    const nextMonthKey = toDateKey(nextMonthDate);

    // Собираем даты с активными задачами для точек-индикаторов
    const scheduledDays = new Set();
    (ctx?.getTodos?.() || []).forEach((t) => {
      if (!t.done && t.due_date) scheduledDays.add(t.due_date);
    });

    const firstOfMonth = new Date(jumpCalYear, jumpCalMonth, 1);
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Пн = 0
    const daysInMonth = new Date(jumpCalYear, jumpCalMonth + 1, 0).getDate();
    const prevMonthDays = new Date(jumpCalYear, jumpCalMonth, 0).getDate();
    const minSelectableKey = getCurrentWeekStartKey();
    const activeAnchor = ensureWindowStart();

    let gridHtml = CAL_DAYS.map((d, idx) =>
      `<span class="date-cal-dow ${idx >= 5 ? "is-weekend" : ""}">${d}</span>`
    ).join("");

    // Хвост предыдущего месяца
    for (let i = 0; i < startWeekday; i++) {
      const dayNum = prevMonthDays - startWeekday + 1 + i;
      const d = new Date(jumpCalYear, jumpCalMonth - 1, dayNum);
      const key = toDateKey(d);
      if (key < minSelectableKey) {
        gridHtml += `<span class="date-cal-day is-other is-disabled">${dayNum}</span>`;
      } else {
        const hasDot = scheduledDays.has(key);
        gridHtml += `<button class="date-cal-day is-other ${hasDot ? "has-dot" : ""}" data-jump-date="${key}" type="button">${dayNum}</button>`;
      }
    }

    // Дни текущего месяца
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(jumpCalYear, jumpCalMonth, day);
      const key = toDateKey(d);
      const isDisabled = key < minSelectableKey;
      const isToday = key === todayKey;
      const isSelected = key === activeAnchor;
      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
      const hasDot = scheduledDays.has(key);
      const holiday = window.HolidayService?.getHoliday?.(key) || null;
      const titleAttr = holiday ? ` title="${window.TagService.escapeHtml(holiday)}"` : "";

      if (isDisabled) {
        gridHtml += `<span class="date-cal-day is-disabled ${isWeekend ? "is-weekend" : ""}">${day}</span>`;
      } else {
        gridHtml += `
          <button
            class="date-cal-day ${isToday ? "is-today" : ""} ${isSelected ? "is-selected" : ""} ${isWeekend ? "is-weekend" : ""} ${hasDot ? "has-dot" : ""} ${holiday ? "is-holiday" : ""}"
            data-jump-date="${key}"
            type="button"${titleAttr}
          >${day}</button>
        `;
      }
    }

    // Хвост следующего месяца, чтобы нижняя строка сетки всегда была полной
    const usedCells = startWeekday + daysInMonth;
    const trailingCount = (7 - (usedCells % 7)) % 7;
    for (let i = 1; i <= trailingCount; i++) {
      const d = new Date(jumpCalYear, jumpCalMonth + 1, i);
      const key = toDateKey(d);
      const hasDot = scheduledDays.has(key);
      const holiday = window.HolidayService?.getHoliday?.(key) || null;
      const titleAttr = holiday ? ` title="${window.TagService.escapeHtml(holiday)}"` : "";
      gridHtml += `
        <button
          class="date-cal-day is-other ${hasDot ? "has-dot" : ""} ${holiday ? "is-holiday" : ""}"
          data-jump-date="${key}"
          type="button"${titleAttr}
        >${i}</button>
      `;
    }

    const minDate = parseDateKey(minSelectableKey);
    const canGoPrevMonth =
      jumpCalYear > minDate.getFullYear() ||
      (jumpCalYear === minDate.getFullYear() && jumpCalMonth > minDate.getMonth());

    const nextWeekDate = addDays(today, 7);
    const inTwoWeeksDate = addDays(today, 14);

    jumpPopoverEl.innerHTML = `
      <div class="jump-cal-head">
        <span class="jump-cal-title">${MONTHS_NOM[jumpCalMonth]} <span class="jump-cal-year">${jumpCalYear}</span></span>
        <div class="jump-cal-arrows">
          <button class="date-cal-nav" id="board-jump-prev-month" type="button" ${canGoPrevMonth ? "" : "disabled"} aria-label="Предыдущий месяц">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <button class="date-cal-nav" id="board-jump-next-month" type="button" aria-label="Следующий месяц">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
      </div>
      <div class="date-cal-grid jump-cal-grid">${gridHtml}</div>
      <div class="jump-quick-strip" role="group" aria-label="Быстрый переход">
        <button class="jump-quick-pill is-today-pill" data-jump-date="${todayKey}" type="button" title="Перейти на сегодня">Сегодня</button>
        <button class="jump-quick-pill" data-jump-date="${nextWeekKey}" type="button" title="${nextWeekDate.getDate()} ${MONTHS_GEN[nextWeekDate.getMonth()]}">+1 нед</button>
        <button class="jump-quick-pill" data-jump-date="${inTwoWeeksKey}" type="button" title="${inTwoWeeksDate.getDate()} ${MONTHS_GEN[inTwoWeeksDate.getMonth()]}">+2 нед</button>
        <button class="jump-quick-pill" data-jump-date="${nextMonthKey}" type="button" title="1 ${MONTHS_GEN[nextMonthDate.getMonth()]}">${MONTHS_SHORT[nextMonthDate.getMonth()]}</button>
      </div>
    `;

    jumpPopoverEl.querySelector("#board-jump-prev-month")?.addEventListener("click", (e) => {
      e.stopPropagation();
      jumpCalMonth -= 1;
      if (jumpCalMonth < 0) {
        jumpCalMonth = 11;
        jumpCalYear -= 1;
      }
      renderJumpPopover();
    });

    jumpPopoverEl.querySelector("#board-jump-next-month")?.addEventListener("click", (e) => {
      e.stopPropagation();
      jumpCalMonth += 1;
      if (jumpCalMonth > 11) {
        jumpCalMonth = 0;
        jumpCalYear += 1;
      }
      renderJumpPopover();
    });

    jumpPopoverEl.querySelectorAll("[data-jump-date]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        jumpToDate(btn.dataset.jumpDate);
      });
    });
  }

  function toggleJumpPopover() {
    if (isJumpPopoverOpen()) {
      closeJumpPopover();
      return;
    }
    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    document.getElementById("sort-popover")?.classList.add("hidden");

    if (mode === "month") {
      const mv = window.CalendarUI?.getViewMonthYear?.();
      const today = getTodayDate();
      jumpCalYear = mv ? mv.year : today.getFullYear();
      jumpCalMonth = mv ? mv.month : today.getMonth();
    } else {
      const startDate = parseDateKey(ensureWindowStart());
      jumpCalYear = startDate.getFullYear();
      jumpCalMonth = startDate.getMonth();
    }
    renderJumpPopover();
    positionJumpPopover();
    monthTriggerBtn?.classList.add("is-open");
  }

  // ==========================================
  // ПОСТРОЕНИЕ КОЛОНОК
  // ==========================================
  function buildColumnDescriptors(visibleTodos, completedTodos = []) {
    const today = getTodayDate();
    const todayKey = getTodayKey();
    const tomorrowKey = toDateKey(addDays(today, 1));
    const yesterdayKey = toDateKey(addDays(today, -1));
    const weekStartKey = getCurrentWeekStartKey();
    const startKey = ensureWindowStart();
    const startDate = parseDateKey(startKey);

    // 1. Прошедшие дни текущей недели (Пн..Вчера) — исчезают автоматически в новый понедельник
    const pastWeekCols = [];
    if (startKey <= todayKey && weekStartKey < todayKey) {
      const weekStartDate = parseDateKey(weekStartKey);
      for (let d = new Date(weekStartDate); toDateKey(d) < todayKey; d = addDays(d, 1)) {
        const key = toDateKey(d);
        const dateShort = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
        const dayLabel = key === yesterdayKey ? "Вчера" : WEEKDAYS_FULL[d.getDay()];
        pastWeekCols.push({
          key,
          dateKey: key,
          kind: "past-day",
          isToday: false,
          isPast: true,
          isWeekend: d.getDay() === 0 || d.getDay() === 6,
          title: `${dateShort} · ${dayLabel}`,
          holiday: window.HolidayService?.getHoliday?.(key) || null,
          shortDay: WEEKDAYS_SHORT[d.getDay()],
          todos: []
        });
      }
    }

    const pastMap = new Map(pastWeekCols.map((c) => [c.key, c]));
    (completedTodos || []).forEach((todo) => {
      if (todo.due_date && pastMap.has(todo.due_date)) {
        pastMap.get(todo.due_date).todos.push(todo);
      }
    });

    // 2. Текущий и будущие дни (скользящее окно 14..42 дня)
    const dayCols = [];
    for (let i = 0; i < daysCount; i++) {
      const d = addDays(startDate, i);
      const key = toDateKey(d);
      const dateShort = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;

      let dayLabel = WEEKDAYS_FULL[d.getDay()];
      if (key === todayKey) dayLabel = "Сегодня";
      else if (key === tomorrowKey) dayLabel = "Завтра";

      dayCols.push({
        key,
        dateKey: key,
        kind: "day",
        isToday: key === todayKey,
        isPast: false,
        isWeekend: d.getDay() === 0 || d.getDay() === 6,
        title: `${dateShort} · ${dayLabel}`,
        holiday: window.HolidayService?.getHoliday?.(key) || null,
        shortDay: WEEKDAYS_SHORT[d.getDay()],
        todos: []
      });
    }

    const lastDayKey = dayCols[dayCols.length - 1].key;
    const dayMap = new Map(dayCols.map((c) => [c.key, c]));
    const overdueTodos = [];
    const beyondTodos = [];

    visibleTodos.forEach((todo) => {
      const due = todo.due_date;
      if (!due) return;
      const isOver = window.DateService ? window.DateService.isOverdue(due, todo.due_time) : (due < todayKey);
      if (isOver) {
        overdueTodos.push(todo);
      } else if (dayMap.has(due)) {
        dayMap.get(due).todos.push(todo);
      } else if (due > lastDayKey) {
        beyondTodos.push(todo);
      }
    });

    // Порядок: [Пн..Вчера слева за краем] -> [Просрочено (если есть)] -> [Сегодня и вперёд]
    const columns = [...pastWeekCols];
    if (overdueTodos.length > 0 && startKey <= todayKey) {
      columns.push({
        key: "overdue",
        dateKey: "overdue",
        kind: "overdue",
        isToday: false,
        isPast: false,
        isWeekend: false,
        title: "Просрочено",
        holiday: null,
        shortDay: "",
        todos: overdueTodos
      });
    }

    columns.push(...dayCols);

    beyondTodos.sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0));
    return {
      columns,
      beyondCount: beyondTodos.length,
      nextBeyondDate: beyondTodos[0]?.due_date || null
    };
  }

  // ==========================================
  // БЫСТРОЕ ДОБАВЛЕНИЕ В КОЛОНКУ (С КНОПКАМИ И ПОДСКАЗКАМИ # И !)
  // ==========================================
  function closeInlineAdd(rerender = false) {
    if (!activeAddDateKey) return;
    activeAddDateKey = null;
    quickPriority = null;
    quickTagIds = [];
    quickSuggestState = null;
    window.TagUI?.closePopover();
    window.PriorityUI?.closePopover();
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    if (rerender) ctx?.onRequestRender?.();
  }

  function openInlineAdd(dateKey) {
    if (!dateKey || dateKey === "overdue") return;
    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    closeJumpPopover();

    activeAddDateKey = dateKey;
    quickPriority = null;
    quickTagIds = [];
    quickSuggestState = null;
    ctx?.onRequestRender?.();

    const focusQuickInput = () => {
      const col = trackEl?.querySelector(`.board-col[data-date="${CSS.escape(dateKey)}"]`);
      const inputEl = col?.querySelector(".board-quick-input");
      if (inputEl) {
        inputEl.focus();
      }
    };

    // Синхронный фокус внутри клика — чтобы на iOS сразу поднималась клавиатура
    focusQuickInput();
  }

  function openTodayQuickAdd() {
    const todayKey = getTodayKey();
    const targetKey = trackEl?.querySelector(`.board-col[data-date="${CSS.escape(todayKey)}"]`)
      ? todayKey
      : ensureWindowStart();
    openInlineAdd(targetKey);
  }

  function autoResizeQuickInput(area) {
    if (!area) return;
    area.style.height = "auto";
    area.style.height = Math.min(130, Math.max(40, area.scrollHeight)) + "px";
  }

  function renderQuickToolbar(form) {
    const toolsRow = form?.querySelector(".board-quick-tools");
    if (!toolsRow) return;

    const prioNorm = window.PriorityService ? window.PriorityService.normalize(quickPriority) : null;
    let prioHtml = "";
    if (prioNorm === null) {
      prioHtml = `
        <button class="board-quick-tool-btn" data-quick-prio type="button" title="Выбрать приоритет (или введите !)">
          ${FLAG_OUTLINE_SVG}
          <span>P1–P3</span>
        </button>
      `;
    } else {
      const info = window.PriorityService.getInfo(prioNorm);
      prioHtml = `
        <div class="board-quick-chip tone-${info.tone}">
          <button class="board-quick-chip-main" data-quick-prio type="button" title="Приоритет: ${info.label}">
            ${FLAG_FILLED_SVG}
            <span>${info.code}</span>
          </button>
          <button class="board-quick-chip-clear" data-quick-prio-clear type="button" title="Убрать приоритет">${CLEAR_SVG}</button>
        </div>
      `;
    }

    const allTags = ctx?.getTags?.() || [];
    const validTags = quickTagIds
      .map((id) => allTags.find((t) => t.id === id))
      .filter(Boolean);

    const tagPillsHtml = validTags.map((tag) => `
      <span class="board-quick-tag-chip" style="--tag-c:${tag.color}">
        <span class="board-quick-tag-dot"></span>
        <span class="board-quick-tag-name">${window.TagService.escapeHtml(tag.name)}</span>
        <button class="board-quick-tag-rm" data-quick-tag-rm="${tag.id}" type="button" title="Убрать тег">${CLEAR_SVG}</button>
      </span>
    `).join("");

    const canAddMoreTags = validTags.length < (window.TagService?.MAX_TAGS_PER_TODO || 3);
    const tagBtnHtml = canAddMoreTags
      ? `
        <button class="board-quick-tool-btn" data-quick-tag type="button" title="Добавить тег (или введите #)">
          ${TAG_SVG}
          <span>${validTags.length ? "+" : "Тег"}</span>
        </button>
      `
      : "";

    toolsRow.innerHTML = `${prioHtml}${tagPillsHtml}${tagBtnHtml}`;

    toolsRow.querySelector("[data-quick-prio]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.PriorityUI?.openPopover({
        mode: "custom",
        anchorEl: e.currentTarget,
        value: quickPriority,
        onSelect: (nextVal) => {
          quickPriority = nextVal;
          renderQuickToolbar(form);
          form.querySelector(".board-quick-input")?.focus();
        }
      });
    });

    toolsRow.querySelector("[data-quick-prio-clear]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      quickPriority = null;
      renderQuickToolbar(form);
      form.querySelector(".board-quick-input")?.focus();
    });

    toolsRow.querySelector("[data-quick-tag]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      window.TagUI?.openPopover({
        mode: "custom",
        anchorEl: e.currentTarget,
        getSelectedIds: () => quickTagIds,
        onChange: (nextIds) => {
          quickTagIds = nextIds.slice(0, window.TagService?.MAX_TAGS_PER_TODO || 3);
          renderQuickToolbar(form);
        }
      });
    });

    toolsRow.querySelectorAll("[data-quick-tag-rm]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const rmId = btn.dataset.quickTagRm;
        quickTagIds = quickTagIds.filter((id) => id !== rmId);
        renderQuickToolbar(form);
        form.querySelector(".board-quick-input")?.focus();
      });
    });
  }

  function hideQuickSuggest(form) {
    quickSuggestState = null;
    const box = form?.querySelector(".board-quick-suggest");
    if (box) {
      box.classList.add("hidden");
      box.innerHTML = "";
    }
  }

  function applyQuickSuggestion(form, area, item) {
    if (!quickSuggestState || !area) return;
    const { kind, startIdx, endIdx } = quickSuggestState;
    const before = area.value.slice(0, startIdx);
    const after = area.value.slice(endIdx);
    const joined = (before + after).replace(/\s{2,}/g, " ");
    area.value = joined.startsWith(" ") ? joined.trimStart() : joined;

    if (kind === "priority") {
      quickPriority = item.value;
    } else if (kind === "tag") {
      const maxTags = window.TagService?.MAX_TAGS_PER_TODO || 3;
      if (!quickTagIds.includes(item.id) && quickTagIds.length < maxTags) {
        quickTagIds = [...quickTagIds, item.id];
      }
    }

    hideQuickSuggest(form);
    renderQuickToolbar(form);
    autoResizeQuickInput(area);
    area.focus();
    const pos = Math.min(before.length, area.value.length);
    area.setSelectionRange(pos, pos);
  }

  function renderQuickSuggestBox(form, area) {
    const box = form?.querySelector(".board-quick-suggest");
    if (!box || !quickSuggestState || !quickSuggestState.items.length) {
      hideQuickSuggest(form);
      return;
    }

    const { kind, items, activeIdx } = quickSuggestState;
    box.innerHTML = items.map((item, idx) => {
      const isAct = idx === activeIdx;
      if (kind === "priority") {
        return `
          <button class="board-suggest-item tone-${item.tone} ${isAct ? "is-active" : ""}" data-sidx="${idx}" type="button">
            <span class="board-suggest-left">
              <span class="board-suggest-icon">${FLAG_FILLED_SVG}</span>
              <span>${item.label}</span>
            </span>
            <span class="board-suggest-code">${item.code}</span>
          </button>
        `;
      }
      return `
        <button class="board-suggest-item ${isAct ? "is-active" : ""}" data-sidx="${idx}" type="button">
          <span class="board-suggest-left">
            <span class="board-suggest-dot" style="background:${item.color}"></span>
            <span>#${window.TagService.escapeHtml(item.name)}</span>
          </span>
        </button>
      `;
    }).join("");

    box.classList.remove("hidden");

    box.querySelectorAll(".board-suggest-item").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        const item = items[Number(btn.dataset.sidx)];
        if (item) applyQuickSuggestion(form, area, item);
      });
    });
  }

  function updateQuickSuggestions(form, area) {
    if (!area) return;
    const val = area.value;
    const caret = area.selectionStart ?? val.length;
    const leftText = val.slice(0, caret);

    // 1. Проверка триггера приоритета (!, !p, !1, !2, !3)
    const prioMatch = leftText.match(/(?:^|\s)(!p?[1-3]?)$/i);
    if (prioMatch) {
      const token = prioMatch[1];
      const startIdx = caret - token.length;
      const query = token.slice(1).toLowerCase();
      const levels = (window.PriorityService?.LEVELS || []).filter((l) => l.value !== null);
      const filtered = levels.filter((l) => {
        if (!query) return true;
        return l.code.toLowerCase().includes(query) || String(l.value) === query;
      });

      if (filtered.length) {
        quickSuggestState = {
          kind: "priority",
          startIdx,
          endIdx: caret,
          items: filtered,
          activeIdx: 0
        };
        renderQuickSuggestBox(form, area);
        return;
      }
    }

    // 2. Проверка триггера тега (# или #начало_названия)
    const tagMatch = leftText.match(/(?:^|\s)(#[^\s#]*)$/);
    if (tagMatch) {
      const token = tagMatch[1];
      const startIdx = caret - token.length;
      const query = token.slice(1).toLowerCase();
      const allTags = ctx?.getTags?.() || [];
      const filtered = allTags
        .filter((t) => !quickTagIds.includes(t.id) && (!query || t.name.toLowerCase().includes(query)))
        .slice(0, 5);

      if (filtered.length) {
        quickSuggestState = {
          kind: "tag",
          startIdx,
          endIdx: caret,
          items: filtered,
          activeIdx: 0
        };
        renderQuickSuggestBox(form, area);
        return;
      }
    }

    hideQuickSuggest(form);
  }

  function renderColumnFooter(colEl, col) {
    const footerEl = colEl.querySelector(".board-col-footer");
    if (!footerEl) return;

    if (col.kind === "overdue" || col.kind === "past-day") {
      if (col.kind === "past-day" && col.todos.length === 0) {
        footerEl.dataset.mode = "past-empty";
        footerEl.innerHTML = `<div class="board-past-empty">День прошёл без задач</div>`;
        footerEl.classList.remove("hidden");
      } else {
        footerEl.dataset.mode = "hidden";
        footerEl.innerHTML = "";
        footerEl.classList.add("hidden");
      }
      return;
    }

    footerEl.classList.remove("hidden");
    const isAdding = activeAddDateKey === col.dateKey;

    if (!isAdding) {
      if (footerEl.dataset.mode === "idle") return;
      footerEl.dataset.mode = "idle";
      footerEl.innerHTML = `
        <button class="board-add-trigger" type="button">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <span>Добавить задачу</span>
        </button>
      `;
      footerEl.querySelector(".board-add-trigger")?.addEventListener("click", (e) => {
        e.stopPropagation();
        openInlineAdd(col.dateKey);
      });
      return;
    }

    if (footerEl.dataset.mode === "form") {
      renderQuickToolbar(footerEl.querySelector(".board-quick-form"));
      return;
    }
    footerEl.dataset.mode = "form";

    footerEl.innerHTML = `
      <form class="board-quick-form" autocomplete="off">
        <textarea class="board-quick-input" rows="2" maxlength="600" placeholder="Название задачи…" aria-label="Добавить задачу на ${window.TagService.escapeHtml(col.title)}"></textarea>
        <div class="board-quick-suggest hidden" role="listbox"></div>
        <div class="board-quick-tools"></div>
        <div class="board-quick-actions">
          <button class="board-quick-cancel" type="button">Отмена</button>
          <button class="board-quick-submit" type="submit">Добавить</button>
        </div>
      </form>
    `;

    const form = footerEl.querySelector(".board-quick-form");
    const area = footerEl.querySelector(".board-quick-input");
    const cancelBtn = footerEl.querySelector(".board-quick-cancel");

    renderQuickToolbar(form);

    const submitTask = async () => {
      if (isSubmittingQuick) return;
      const val = (area?.value || "").replace(/\r?\n+/g, " ").replace(/\s{2,}/g, " ").trim();
      if (!val) {
        area?.focus();
        return;
      }
      isSubmittingQuick = true;
      const prioToSend = quickPriority;
      const tagsToSend = quickTagIds.slice();
      area.value = "";
      area.blur();
      closeInlineAdd(true);

      try {
        await ctx?.onQuickAddTodo?.(val, col.dateKey, {
          priority: prioToSend,
          tagIds: tagsToSend
        });
      } finally {
        isSubmittingQuick = false;
      }
    };

    area?.addEventListener("input", () => {
      autoResizeQuickInput(area);
      updateQuickSuggestions(form, area);
    });

    area?.addEventListener("keydown", (e) => {
      if (quickSuggestState && quickSuggestState.items.length) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          quickSuggestState.activeIdx = (quickSuggestState.activeIdx + 1) % quickSuggestState.items.length;
          renderQuickSuggestBox(form, area);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          const len = quickSuggestState.items.length;
          quickSuggestState.activeIdx = (quickSuggestState.activeIdx - 1 + len) % len;
          renderQuickSuggestBox(form, area);
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          const chosen = quickSuggestState.items[quickSuggestState.activeIdx];
          if (chosen) applyQuickSuggestion(form, area, chosen);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          hideQuickSuggest(form);
          return;
        }
      }

      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submitTask();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeInlineAdd(true);
      }
    });

    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      submitTask();
    });

    cancelBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      closeInlineAdd(true);
    });
  }

  // ==========================================
  // РЕНДЕР КОЛОНОК И DRAG & DROP МЕЖДУ ДНЯМИ
  // ==========================================
  function createColumnElement(col) {
    const section = document.createElement("section");
    section.className = "board-col";
    section.dataset.colKey = col.key;
    section.dataset.date = col.dateKey;
    section.dataset.colKind = col.kind;
    if (col.isToday) section.dataset.isToday = "true";

    section.innerHTML = `
      <header class="board-col-head">
        <div class="board-col-head-line">
          <h2 class="board-col-title"></h2>
          <span class="board-col-count hidden">0</span>
        </div>
        <div class="board-col-holiday hidden"></div>
      </header>
      <div class="board-col-body">
        <ul class="board-col-list"></ul>
      </div>
      <div class="board-col-footer"></div>
    `;
    return section;
  }

  function createMoreColumn(beyondCount, nextBeyondDate) {
    const section = document.createElement("section");
    section.className = "board-more-col";
    section.dataset.colKey = "__more__";

    const beyondHtml = beyondCount > 0
      ? `<span class="board-more-badge">Дальше ещё задач: ${beyondCount}</span>`
      : `<span class="board-more-hint">Планируйте вперёд</span>`;

    section.innerHTML = `
      <div class="board-more-card">
        ${beyondHtml}
        <button class="board-more-btn" id="board-load-more-days" type="button">+ Ещё 7 дней</button>
        ${nextBeyondDate ? `<button class="board-more-jump" id="board-jump-beyond" type="button">К ближайшей задаче →</button>` : ""}
      </div>
    `;

    section.querySelector("#board-load-more-days")?.addEventListener("click", () => {
      navigateBoard(1);
    });
    section.querySelector("#board-jump-beyond")?.addEventListener("click", () => {
      if (nextBeyondDate) jumpToDate(nextBeyondDate);
    });
    return section;
  }

  function syncCardDraggable(listEl) {
    if (!listEl) return;
    const isDesktop = document.body.classList.contains("device-desktop");
    Array.from(listEl.children).forEach((node) => {
      if (!node.classList.contains("todo-item")) return;
      const canDrag = isDesktop && !node.classList.contains("is-editing");
      node.draggable = canDrag;
    });
  }

  function setupDragAndDrop() {
    if (!trackEl) return;

    trackEl.addEventListener("dragstart", (e) => {
      if (!document.body.classList.contains("device-desktop")) return;
      const card = e.target.closest?.(".todo-item");
      if (!card || card.classList.contains("is-editing")) {
        e.preventDefault();
        return;
      }
      if (e.target.closest?.("button, input, textarea, a")) {
        e.preventDefault();
        return;
      }

      const col = card.closest(".board-col");
      dragTodoId = card.dataset.id || null;
      dragSourceDate = col?.dataset.date || null;

      if (e.dataTransfer && dragTodoId) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", dragTodoId);
      }
      requestAnimationFrame(() => card.classList.add("is-dragging"));
    });

    const resolveDropColumn = (target, clientX) => {
      const direct = target?.closest?.('.board-col[data-col-kind="day"]');
      if (direct) return direct;
      if (typeof clientX !== "number") return null;
      const dayCols = trackEl.querySelectorAll('.board-col[data-col-kind="day"]');
      for (const c of dayCols) {
        const r = c.getBoundingClientRect();
        if (clientX >= r.left - 5 && clientX <= r.right + 5) {
          return c;
        }
      }
      return null;
    };

    trackEl.addEventListener("dragover", (e) => {
      if (!dragTodoId) return;
      const col = resolveDropColumn(e.target, e.clientX);
      if (!col) return;

      trackEl.querySelectorAll(".board-col.is-drop-target").forEach((c) => {
        if (c !== col) c.classList.remove("is-drop-target");
      });
      if (col.dataset.date === dragSourceDate) return;

      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      col.classList.add("is-drop-target");
    });

    trackEl.addEventListener("dragleave", (e) => {
      if (!dragTodoId) return;
      if (!trackEl.contains(e.relatedTarget)) {
        trackEl.querySelectorAll(".board-col.is-drop-target").forEach((c) => c.classList.remove("is-drop-target"));
      }
    });

    trackEl.addEventListener("drop", async (e) => {
      if (!dragTodoId) return;
      const col = resolveDropColumn(e.target, e.clientX);
      trackEl.querySelectorAll(".board-col.is-drop-target").forEach((c) => c.classList.remove("is-drop-target"));
      trackEl.querySelectorAll(".todo-item.is-dragging").forEach((c) => c.classList.remove("is-dragging"));

      const todoId = dragTodoId;
      const srcDate = dragSourceDate;
      dragTodoId = null;
      dragSourceDate = null;

      if (!col) return;
      e.preventDefault();
      const targetDate = col.dataset.date;
      if (targetDate && targetDate !== srcDate) {
        await ctx?.onMoveTodoToDate?.(todoId, targetDate);
      }
    });

    trackEl.addEventListener("dragend", () => {
      lastDragEndAt = Date.now();
      dragTodoId = null;
      dragSourceDate = null;
      trackEl.querySelectorAll(".board-col.is-drop-target").forEach((c) => c.classList.remove("is-drop-target"));
      trackEl.querySelectorAll(".todo-item.is-dragging").forEach((c) => c.classList.remove("is-dragging"));
    });
  }

  function renderBoard(visibleTodos, validIdSet, completedTodos = []) {
    if (!boardRootEl || !trackEl) return;

    boardRootEl.classList.remove("hidden");

    const { columns, beyondCount, nextBeyondDate } = buildColumnDescriptors(visibleTodos, completedTodos);
    const existingMap = new Map();
    Array.from(trackEl.children).forEach((child) => {
      if (child.classList.contains("board-col") && child.dataset.colKey) {
        existingMap.set(child.dataset.colKey, child);
      } else {
        child.remove();
      }
    });

    if (activeAddDateKey && !columns.some((c) => c.dateKey === activeAddDateKey && c.kind === "day")) {
      activeAddDateKey = null;
      quickPriority = null;
      quickTagIds = [];
      quickSuggestState = null;
    }

    const desiredCols = columns.map((col) => {
      let colEl = existingMap.get(col.key);
      if (colEl) {
        existingMap.delete(col.key);
      } else {
        colEl = createColumnElement(col);
      }

      colEl.classList.toggle("is-overdue", col.kind === "overdue");
      colEl.classList.toggle("is-past-day", col.kind === "past-day");
      colEl.classList.toggle("is-today", col.isToday);
      colEl.classList.toggle("is-weekend", col.isWeekend && !col.isToday);
      colEl.classList.toggle("is-holiday", Boolean(col.holiday));
      colEl.classList.toggle("has-tasks", col.todos.length > 0);
      colEl.dataset.date = col.dateKey;
      colEl.dataset.colKind = col.kind;
      if (col.isToday) colEl.dataset.isToday = "true";
      else delete colEl.dataset.isToday;

      const titleEl = colEl.querySelector(".board-col-title");
      const countEl = colEl.querySelector(".board-col-count");
      const holidayEl = colEl.querySelector(".board-col-holiday");
      const listEl = colEl.querySelector(".board-col-list");

      if (titleEl && titleEl.textContent !== col.title) titleEl.textContent = col.title;
      if (countEl) {
        const cnt = String(col.todos.length);
        if (countEl.textContent !== cnt) countEl.textContent = cnt;
        countEl.classList.toggle("hidden", col.todos.length === 0);
      }

      if (holidayEl) {
        if (col.holiday) {
          const nextHtml = `${HOLIDAY_DOT_HTML}<span>${window.TagService.escapeHtml(col.holiday)}</span>`;
          if (holidayEl.dataset.label !== col.holiday) {
            holidayEl.dataset.label = col.holiday;
            holidayEl.innerHTML = nextHtml;
          }
          holidayEl.classList.remove("hidden");
        } else {
          holidayEl.dataset.label = "";
          holidayEl.innerHTML = "";
          holidayEl.classList.add("hidden");
        }
      }

      if (listEl) {
        window.TaskUI.syncList(listEl, col.todos, validIdSet, null, { hideDueDate: col.kind !== "overdue" });
        if (col.kind !== "past-day") {
          syncCardDraggable(listEl);
        } else {
          Array.from(listEl.children).forEach((node) => {
            if (node.classList.contains("todo-item")) node.draggable = false;
          });
        }
      }

      renderColumnFooter(colEl, col);
      return colEl;
    });

    existingMap.forEach((stale) => stale.remove());

    desiredCols.forEach((node, idx) => {
      const cur = trackEl.children[idx];
      if (cur !== node) {
        trackEl.insertBefore(node, cur || null);
      }
    });

    // Финальная лёгкая колонка «+ Ещё 7 дней»
    trackEl.appendChild(createMoreColumn(beyondCount, nextBeyondDate));

    if (needsInitialScroll) {
      needsInitialScroll = false;
      requestAnimationFrame(() => {
        const anchorCol = trackEl?.querySelector('.board-col[data-col-kind="overdue"]') ||
          trackEl?.querySelector('.board-col[data-is-today="true"]');
        if (anchorCol && trackEl) {
          const prevBehavior = trackEl.style.scrollBehavior;
          trackEl.style.scrollBehavior = "auto";
          trackEl.scrollLeft = Math.max(0, anchorCol.offsetLeft - 4);
          trackEl.style.scrollBehavior = prevBehavior;
        }
        syncNavButtons();
      });
    } else {
      requestAnimationFrame(syncNavButtons);
    }
  }

  function hideBoard() {
    needsInitialScroll = true;
    activeAddDateKey = null;
    quickPriority = null;
    quickTagIds = [];
    quickSuggestState = null;
    closeJumpPopover();
    if (boardRootEl) {
      boardRootEl.classList.add("hidden");
    }
    if (trackEl && trackEl.children.length > 0) {
      trackEl.innerHTML = "";
    }
    document.body.classList.remove("is-board-view");
  }

  function resetState() {
    windowStartKey = null;
    daysCount = BASE_DAYS;
    activeAddDateKey = null;
    quickPriority = null;
    quickTagIds = [];
    quickSuggestState = null;
    hideBoard();
  }

  function init(context) {
    ctx = context;
    viewBarEl = document.getElementById("upcoming-view-bar");
    boardRootEl = document.getElementById("upcoming-board");
    trackEl = document.getElementById("upcoming-board-track");
    monthTriggerBtn = document.getElementById("board-month-trigger");
    monthLabelEl = document.getElementById("board-month-label");
    jumpPopoverEl = document.getElementById("board-jump-popover");
    navControlsEl = document.getElementById("board-nav-controls");
    scrollPrevBtn = document.getElementById("board-scroll-prev");
    scrollNextBtn = document.getElementById("board-scroll-next");
    jumpTodayBtn = document.getElementById("board-jump-today");
    modeBtns = Array.from(document.querySelectorAll(".upcoming-view-btn"));

    modeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        setMode(btn.dataset.upcomingView);
      });
    });

    monthTriggerBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleJumpPopover();
    });

    scrollPrevBtn?.addEventListener("click", () => {
      if (mode === "month") window.CalendarUI?.shiftMonth?.(-1);
      else navigateBoard(-1);
    });
    scrollNextBtn?.addEventListener("click", () => {
      if (mode === "month") window.CalendarUI?.shiftMonth?.(1);
      else navigateBoard(1);
    });
    jumpTodayBtn?.addEventListener("click", () => {
      if (mode === "month") window.CalendarUI?.goToToday?.();
      else scrollToToday();
    });

    let scrollSyncTimer = null;
    trackEl?.addEventListener("scroll", () => {
      if (scrollSyncTimer) clearTimeout(scrollSyncTimer);
      scrollSyncTimer = setTimeout(() => {
        scrollSyncTimer = null;
        requestAnimationFrame(syncNavButtons);
      }, 90);
    }, { passive: true });
    window.addEventListener("resize", () => {
      if (isJumpPopoverOpen()) closeJumpPopover();
      if (boardRootEl && !boardRootEl.classList.contains("hidden")) {
        syncNavButtons();
      }
    });

    const commitOrCloseOutside = async () => {
      if (!activeAddDateKey || !trackEl || isSubmittingQuick) return;
      const dateKey = activeAddDateKey;
      const activeCol = trackEl.querySelector(`.board-col[data-date="${CSS.escape(dateKey)}"]`);
      const form = activeCol?.querySelector(".board-quick-form");
      const area = form?.querySelector(".board-quick-input");
      const val = (area?.value || "").replace(/\r?\n+/g, " ").replace(/\s{2,}/g, " ").trim();

      if (!val) {
        closeInlineAdd(true);
        return;
      }

      isSubmittingQuick = true;
      const prioToSend = quickPriority;
      const tagsToSend = quickTagIds.slice();
      if (area) {
        area.value = "";
        area.blur();
      }
      closeInlineAdd(true);

      try {
        await ctx?.onQuickAddTodo?.(val, dateKey, {
          priority: prioToSend,
          tagIds: tagsToSend
        });
      } finally {
        isSubmittingQuick = false;
      }
    };

    document.addEventListener("pointerdown", (e) => {
      if (isJumpPopoverOpen()) {
        if (!jumpPopoverEl.contains(e.target) && !monthTriggerBtn?.contains(e.target)) {
          closeJumpPopover();
        }
      }

      outsideTapStart = null;
      if (!activeAddDateKey || !trackEl) return;
      const activeCol = trackEl.querySelector(`.board-col[data-date="${CSS.escape(activeAddDateKey)}"]`);
      const form = activeCol?.querySelector(".board-quick-form");
      if (!form) return;
      if (form.contains(e.target)) return;
      if (document.getElementById("tag-popover")?.contains(e.target)) return;
      if (document.getElementById("priority-popover")?.contains(e.target)) return;
      if (document.getElementById("tag-modal")?.contains(e.target)) return;

      outsideTapStart = { x: e.clientX, y: e.clientY };
    });

    document.addEventListener("pointerup", (e) => {
      if (!outsideTapStart) return;
      const dist = Math.hypot(e.clientX - outsideTapStart.x, e.clientY - outsideTapStart.y);
      outsideTapStart = null;
      // Срабатывает только на осознанный тап/клик мимо (не на свайп/прокрутку)
      if (dist <= 12) {
        commitOrCloseOutside();
      }
    });

    document.addEventListener("pointercancel", () => {
      outsideTapStart = null;
    });

    setupDragAndDrop();
    syncControlsUI();

    window.HistoryManager?.registerProvider?.("upcomingView", {
      capture: (base) => (base.page === "tasks" && base.status === "upcoming" ? mode : null),
      apply: (val, snap) => {
        if (snap?.page === "tasks" && snap?.status === "upcoming" && val) {
          setMode(val, true);
        }
      }
    });
  }

  return {
    init,
    getMode,
    setMode,
    isBoardActive,
    isMonthActive,
    getCurrentWeekStartKey,
    syncControlsUI,
    updateNavState,
    openDateInBoard,
    renderBoard,
    hideBoard,
    closeInlineAdd,
    closeJumpPopover,
    openTodayQuickAdd,
    wasRecentlyDragged: () => Date.now() - lastDragEndAt < 260,
    resetState
  };
})();
