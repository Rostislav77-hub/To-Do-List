// ==========================================
// СЕРВИС ПРАЗДНИЧНЫХ ДНЕЙ (HolidayService)
// Короткий набор главных дат года + авторасчёт Пасхи и Троицы
// ==========================================
window.HolidayService = (() => {
  const yearCache = new Map();

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function dateKey(y, m, d) {
    return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  function calcOrthodoxEaster(year) {
    const a = year % 4;
    const b = year % 7;
    const c = year % 19;
    const d = (19 * c + 15) % 30;
    const e = (2 * a + 4 * b - d + 34) % 7;
    const month = Math.floor((d + e + 114) / 31); // 3=Март, 4=Апрель (юлианский)
    const day = ((d + e + 114) % 31) + 1;
    const offset = Math.floor(year / 100) - Math.floor(year / 400) - 2;
    const dt = new Date(year, month - 1, day);
    dt.setDate(dt.getDate() + offset);
    return dt;
  }

  function getYearMap(year) {
    if (yearCache.has(year)) return yearCache.get(year);

    const map = new Map([
      [dateKey(year, 1, 1), "Новый год"],
      [dateKey(year, 3, 8), "8 Марта"],
      [dateKey(year, 5, 1), "День труда"],
      [dateKey(year, 5, 8), "День памяти и победы"],
      [dateKey(year, 6, 28), "День Конституции"],
      [dateKey(year, 7, 15), "День Государственности"],
      [dateKey(year, 8, 24), "День Независимости"],
      [dateKey(year, 10, 1), "День защитников"],
      [dateKey(year, 12, 25), "Рождество"],
      [dateKey(year, 12, 31), "Канун Нового года"]
    ]);

    const easter = calcOrthodoxEaster(year);
    const easterKey = dateKey(easter.getFullYear(), easter.getMonth() + 1, easter.getDate());
    map.set(easterKey, "Пасха");

    const trinity = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate());
    trinity.setDate(trinity.getDate() + 49);
    const trinityKey = dateKey(trinity.getFullYear(), trinity.getMonth() + 1, trinity.getDate());
    map.set(trinityKey, "Троица");

    yearCache.set(year, map);
    return map;
  }

  function getHoliday(key) {
    if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const year = Number(key.slice(0, 4));
    return getYearMap(year).get(key) || null;
  }

  return { getHoliday };
})();

// ==========================================
// МОДУЛЬ КАЛЕНДАРЯ ПО МЕСЯЦАМ (CalendarUI — v1.10.0)
// ПК: двухколоночный макет «Сетка месяца + Закреплённая панель дня»
//     с полосками активных и выполненных задач, Drag & Drop, праздниками
//     и сводкой по месяцу.
// Телефон: компактный календарь со свайпом месяцев, точками приоритетов
//          и списком выбранного дня (активные + выполненные) под сеткой.
// ==========================================
window.CalendarUI = (() => {
  const MONTHS_NOM = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  const MONTHS_GEN = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const WEEKDAYS_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  const WEEKDAYS_FULL = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
  const MAX_DESKTOP_PILLS = 3;

  const FLAG_OUTLINE_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4"/></svg>`;
  const FLAG_FILLED_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"/><path d="M4 4h11l-1.8 4.5L15 13H4" fill="currentColor" fill-opacity="0.28"/></svg>`;
  const TAG_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9 2H3a1 1 0 00-1 1v6l6 6 6-6-5-7z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5.5" cy="6.5" r="1" fill="currentColor"/></svg>`;
  const CLEAR_SVG = `<svg width="10" height="10" viewBox="0 0 15 15" fill="none" aria-hidden="true"><path d="M3 3l9 9M12 3l-9 9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
  const PLUS_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.5v11M2.5 8h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  const CHECK_SVG = `<svg width="9" height="7" viewBox="0 0 11 9" fill="none" aria-hidden="true"><path d="M1 4l3.5 3.5L10 1" stroke="#0f0e17" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const CHEVRON_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;
  const ARROW_RIGHT_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`;
  const HOLIDAY_DOT_HTML = `<span class="holiday-dot" aria-hidden="true"></span>`;
  const SIDE_COLLAPSE_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/></svg>`;
  const SIDE_STORAGE_KEY = "calendar_side_collapsed";

  let ctx = null;

  // Текущий отображаемый месяц и выбранный день (единый для ПК и телефона)
  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth();
  let selectedDateKey = null;
  let sideCollapsed = readSideCollapsed();

  // Сворачиваемая плашка просроченных задач
  let overdueOpen = false;

  // Быстрое добавление задачи
  let quickAddOpen = false;
  let quickPriority = null;
  let quickTagIds = [];
  let quickSuggestState = null;
  let isSubmittingQuick = false;
  let outsideTapStart = null;

  // Drag & Drop на ПК
  let dragTodoId = null;
  let dragSourceDate = null;

  // Последние данные рендера
  let lastVisibleTodos = [];
  let lastCompletedTodos = [];
  let lastValidIdSet = new Set();

  // Свайп месяца на телефоне
  let swipeStart = null;

  // DOM-элементы
  let rootEl = null;
  let mainColEl = null;
  let overdueEl = null;
  let desktopGridEl = null;
  let desktopSideEl = null;
  let sideToggleBtn = null;
  let mobileWrapEl = null;

  function readSideCollapsed() {
    try {
      return localStorage.getItem(SIDE_STORAGE_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function saveSideCollapsed(val) {
    try {
      localStorage.setItem(SIDE_STORAGE_KEY, val ? "1" : "0");
    } catch (_) {}
  }

  function syncSidePanelVisibility() {
    const desktop = isDesktop();
    const collapsed = desktop && sideCollapsed;
    rootEl?.classList.toggle("is-side-collapsed", collapsed);
    if (desktopSideEl) {
      desktopSideEl.classList.toggle("hidden", !desktop);
      desktopSideEl.setAttribute("aria-hidden", String(collapsed));
      desktopSideEl.inert = collapsed;
    }
    if (sideToggleBtn) {
      sideToggleBtn.classList.toggle("is-panel-open", !sideCollapsed);
      sideToggleBtn.setAttribute("aria-pressed", String(!sideCollapsed));
      sideToggleBtn.title = sideCollapsed ? "Показать панель дня" : "Свернуть панель дня";
    }
  }

  function setSideCollapsed(nextCollapsed, rerender = false) {
    const clean = Boolean(nextCollapsed);
    if (clean === sideCollapsed) {
      syncSidePanelVisibility();
      return;
    }
    sideCollapsed = clean;
    saveSideCollapsed(clean);
    if (clean) {
      if (quickAddOpen) {
        closeQuickAdd(false);
        const footerEl = desktopSideEl?.querySelector(".cal-side-footer");
        if (footerEl) mountQuickFooter(footerEl, ensureSelectedDate());
      }
    } else if (isDesktop() && desktopSideEl) {
      const { activeByDate, doneByDate } = groupTodosByDate(lastVisibleTodos, lastCompletedTodos);
      renderDesktopSidePanel(activeByDate, doneByDate, lastValidIdSet);
    }
    syncSidePanelVisibility();
    if (rerender) ctx?.onRequestRender?.();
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

  function isDesktop() {
    return document.body.classList.contains("device-desktop");
  }

  function ensureSelectedDate() {
    if (!selectedDateKey) {
      selectedDateKey = getTodayKey();
    }
    return selectedDateKey;
  }

  function formatDayHeading(dateKey) {
    const today = getTodayDate();
    const todayKey = getTodayKey();
    const tomorrowKey = toDateKey(addDays(today, 1));
    const yesterdayKey = toDateKey(addDays(today, -1));
    const d = parseDateKey(dateKey);
    const shortDate = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;

    if (dateKey === todayKey) return `${shortDate} · Сегодня`;
    if (dateKey === tomorrowKey) return `${shortDate} · Завтра`;
    if (dateKey === yesterdayKey) return `${shortDate} · Вчера`;
    return `${shortDate} · ${WEEKDAYS_FULL[d.getDay()]}`;
  }

  function getPriorityTone(todo) {
    const val = window.PriorityService ? window.PriorityService.normalize(todo?.priority) : null;
    if (val === 1) return "p1";
    if (val === 2) return "p2";
    if (val === 3) return "p3";
    return "none";
  }

  function getMonthCells(year, month) {
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7; // Пн = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    const gridStart = new Date(year, month, 1 - startOffset);

    const cells = [];
    for (let i = 0; i < totalCells; i++) {
      const d = addDays(gridStart, i);
      cells.push({
        date: d,
        key: toDateKey(d),
        dayNum: d.getDate(),
        monthIdx: d.getMonth(),
        isCurrentMonth: d.getMonth() === month && d.getFullYear() === year,
        isWeekend: d.getDay() === 0 || d.getDay() === 6
      });
    }
    return cells;
  }

  function groupTodosByDate(visibleTodos, completedTodos) {
    const todayKey = getTodayKey();
    const activeByDate = new Map();
    const doneByDate = new Map();
    const overdue = [];

    visibleTodos.forEach((todo) => {
      const due = todo.due_date;
      if (!due) return;
      const isOver = window.DateService ? window.DateService.isOverdue(due, todo.due_time) : (due < todayKey);
      if (isOver) {
        overdue.push(todo);
      }
      if (!activeByDate.has(due)) activeByDate.set(due, []);
      activeByDate.get(due).push(todo);
    });

    (completedTodos || []).forEach((todo) => {
      const due = todo.due_date;
      if (!due) return;
      if (!doneByDate.has(due)) doneByDate.set(due, []);
      doneByDate.get(due).push(todo);
    });

    return { activeByDate, doneByDate, overdue };
  }

  // ==========================================
  // НАВИГАЦИЯ ПО МЕСЯЦАМ (< | СЕГОДНЯ | > И ПЕРЕХОД К ДАТЕ)
  // ==========================================
  function syncHeaderNav() {
    const today = getTodayDate();
    const isCurrentMonth = viewYear === today.getFullYear() && viewMonth === today.getMonth();
    window.BoardUI?.updateNavState?.({
      label: `${MONTHS_NOM[viewMonth]} ${viewYear}`,
      prevDisabled: false,
      isViewingToday: isCurrentMonth
    });
  }

  function shiftMonth(delta) {
    closeQuickAdd(false);
    viewMonth += delta;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    } else if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }

    const today = getTodayDate();
    if (viewYear === today.getFullYear() && viewMonth === today.getMonth()) {
      selectedDateKey = getTodayKey();
    } else {
      selectedDateKey = toDateKey(new Date(viewYear, viewMonth, 1));
    }

    ctx?.onRequestRender?.();
  }

  function goToToday() {
    closeQuickAdd(false);
    const today = getTodayDate();
    viewYear = today.getFullYear();
    viewMonth = today.getMonth();
    selectedDateKey = getTodayKey();
    ctx?.onRequestRender?.();
  }

  function jumpToDate(targetKey) {
    const safeKey = targetKey || getTodayKey();
    const d = parseDateKey(safeKey);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    selectedDateKey = safeKey;
    closeQuickAdd(false);
    ctx?.onRequestRender?.();
  }

  function getAnchorDateKey() {
    return ensureSelectedDate();
  }

  function getViewMonthYear() {
    return { year: viewYear, month: viewMonth };
  }

  function jumpToMonth(year, month) {
    closeQuickAdd(false);
    viewYear = year;
    viewMonth = month;
    const today = getTodayDate();
    if (viewYear === today.getFullYear() && viewMonth === today.getMonth()) {
      selectedDateKey = getTodayKey();
    } else {
      selectedDateKey = toDateKey(new Date(viewYear, viewMonth, 1));
    }
    ctx?.onRequestRender?.();
  }

  // ==========================================
  // БЫСТРОЕ ДОБАВЛЕНИЕ ЗАДАЧИ (ПАНЕЛЬ ДНЯ НА ПК / АГЕНДА НА ТЕЛЕФОНЕ)
  // ==========================================
  function resetQuickDraft() {
    quickPriority = null;
    quickTagIds = [];
    quickSuggestState = null;
    window.TagUI?.closePopover();
    window.PriorityUI?.closePopover();
  }

  function closeQuickAdd(rerender = false) {
    if (!quickAddOpen) return;
    quickAddOpen = false;
    resetQuickDraft();
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    if (rerender) ctx?.onRequestRender?.();
  }

  function getActiveQuickContainer() {
    if (isDesktop() && desktopSideEl) {
      return {
        dateKey: ensureSelectedDate(),
        footerEl: desktopSideEl.querySelector(".cal-side-footer")
      };
    }
    if (!isDesktop() && mobileWrapEl) {
      return {
        dateKey: ensureSelectedDate(),
        footerEl: mobileWrapEl.querySelector(".cal-mobile-footer")
      };
    }
    return null;
  }

  function openQuickAdd(dateKey = null) {
    const todayKey = getTodayKey();
    let targetKey = dateKey || ensureSelectedDate();
    if (targetKey < todayKey) targetKey = todayKey;

    window.TagUI?.closePopover();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    window.BoardUI?.closeJumpPopover?.();

    const d = parseDateKey(targetKey);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    if (isDesktop() && sideCollapsed) {
      sideCollapsed = false;
      saveSideCollapsed(false);
      syncSidePanelVisibility();
    }
    selectedDateKey = targetKey;
    quickAddOpen = true;
    resetQuickDraft();
    ctx?.onRequestRender?.();

    // Синхронный фокус — iOS сразу поднимает клавиатуру
    const active = getActiveQuickContainer();
    const inputEl = active?.footerEl?.querySelector(".board-quick-input");
    if (inputEl) {
      inputEl.focus();
    }
  }

  function openQuickAddFromHotkey() {
    openQuickAdd(ensureSelectedDate());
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
        quickSuggestState = { kind: "priority", startIdx, endIdx: caret, items: filtered, activeIdx: 0 };
        renderQuickSuggestBox(form, area);
        return;
      }
    }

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
        quickSuggestState = { kind: "tag", startIdx, endIdx: caret, items: filtered, activeIdx: 0 };
        renderQuickSuggestBox(form, area);
        return;
      }
    }

    hideQuickSuggest(form);
  }

  function mountQuickFooter(footerEl, dateKey) {
    if (!footerEl) return;

    const isPastDay = dateKey < getTodayKey();
    if (isPastDay) {
      footerEl.dataset.mode = "past";
      footerEl.dataset.dateKey = dateKey;
      footerEl.innerHTML = "";
      footerEl.classList.add("hidden");
      return;
    }

    footerEl.classList.remove("hidden");

    if (!quickAddOpen) {
      if (footerEl.dataset.mode === "idle" && footerEl.dataset.dateKey === dateKey) return;
      footerEl.dataset.mode = "idle";
      footerEl.dataset.dateKey = dateKey;
      footerEl.innerHTML = `
        <button class="board-add-trigger" type="button">
          ${PLUS_SVG}
          <span>Добавить задачу</span>
        </button>
      `;
      footerEl.querySelector(".board-add-trigger")?.addEventListener("click", (e) => {
        e.stopPropagation();
        openQuickAdd(dateKey);
      });
      return;
    }

    if (footerEl.dataset.mode === "form" && footerEl.dataset.dateKey === dateKey) {
      renderQuickToolbar(footerEl.querySelector(".board-quick-form"));
      return;
    }

    footerEl.dataset.mode = "form";
    footerEl.dataset.dateKey = dateKey;
    footerEl.innerHTML = `
      <form class="board-quick-form" autocomplete="off">
        <textarea class="board-quick-input" rows="2" maxlength="600" placeholder="Название задачи…" aria-label="Добавить задачу на ${window.TagService.escapeHtml(formatDayHeading(dateKey))}"></textarea>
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
      closeQuickAdd(true);

      try {
        await ctx?.onQuickAddTodo?.(val, dateKey, {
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
        closeQuickAdd(true);
      }
    });

    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      submitTask();
    });

    cancelBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      closeQuickAdd(true);
    });
  }

  async function commitOrCloseOutsideQuick() {
    if (!quickAddOpen || isSubmittingQuick) return;
    const active = getActiveQuickContainer();
    if (!active?.footerEl) return;
    const area = active.footerEl.querySelector(".board-quick-input");
    const val = (area?.value || "").replace(/\r?\n+/g, " ").replace(/\s{2,}/g, " ").trim();

    if (!val) {
      closeQuickAdd(true);
      return;
    }

    isSubmittingQuick = true;
    const prioToSend = quickPriority;
    const tagsToSend = quickTagIds.slice();
    const targetDate = active.dateKey;
    if (area) {
      area.value = "";
      area.blur();
    }
    closeQuickAdd(true);

    try {
      await ctx?.onQuickAddTodo?.(val, targetDate, {
        priority: prioToSend,
        tagIds: tagsToSend
      });
    } finally {
      isSubmittingQuick = false;
    }
  }

  // ==========================================
  // ПРОСРОЧЕННЫЕ ЗАДАЧИ (СВОРАЧИВАЕМАЯ ПЛАШКА НАД СЕТКОЙ)
  // ==========================================
  function renderOverdueStrip(overdueTodos, validIdSet) {
    if (!overdueEl) return;

    if (!overdueTodos.length) {
      overdueOpen = false;
      overdueEl.classList.add("hidden");
      overdueEl.innerHTML = "";
      return;
    }

    overdueEl.classList.remove("hidden");
    const desktopMode = isDesktop();

    let listEl = overdueEl.querySelector(".cal-overdue-list");
    let pillsWrap = overdueEl.querySelector(".cal-overdue-pills");
    const needsSkeleton = !overdueEl.querySelector(".cal-overdue-toggle") ||
      (desktopMode && overdueOpen && !pillsWrap) ||
      (!desktopMode && overdueOpen && !listEl);

    if (needsSkeleton) {
      overdueEl.innerHTML = `
        <button class="cal-overdue-toggle" type="button" aria-expanded="${String(overdueOpen)}">
          <span class="cal-overdue-left">
            <span class="cal-overdue-dot" aria-hidden="true"></span>
            <span class="cal-overdue-title">Просрочено</span>
            <span class="cal-overdue-count">${overdueTodos.length}</span>
          </span>
          <span class="cal-overdue-hint">${desktopMode ? (overdueOpen ? "Перетащите на любой день" : "Показать") : (overdueOpen ? "Скрыть" : "Показать")}</span>
          <span class="cal-overdue-chev">${CHEVRON_SVG}</span>
        </button>
        <div class="cal-overdue-body ${overdueOpen ? "" : "hidden"}">
          ${desktopMode ? `<div class="cal-overdue-pills"></div>` : `<ul class="cal-overdue-list"></ul>`}
        </div>
      `;

      overdueEl.querySelector(".cal-overdue-toggle")?.addEventListener("click", () => {
        overdueOpen = !overdueOpen;
        renderOverdueStrip(lastVisibleTodos.filter((t) => t.due_date && (window.DateService ? window.DateService.isOverdue(t.due_date, t.due_time) : t.due_date < getTodayKey())), lastValidIdSet);
      });
    }

    overdueEl.classList.toggle("is-open", overdueOpen);
    const toggleBtn = overdueEl.querySelector(".cal-overdue-toggle");
    const countEl = overdueEl.querySelector(".cal-overdue-count");
    const hintEl = overdueEl.querySelector(".cal-overdue-hint");
    const bodyEl = overdueEl.querySelector(".cal-overdue-body");

    toggleBtn?.setAttribute("aria-expanded", String(overdueOpen));
    if (countEl) countEl.textContent = String(overdueTodos.length);
    if (hintEl) {
      hintEl.textContent = desktopMode
        ? (overdueOpen ? "Перетащите на любой день в календаре" : "Показать")
        : (overdueOpen ? "Скрыть" : "Показать");
    }
    bodyEl?.classList.toggle("hidden", !overdueOpen);

    if (!overdueOpen) return;

    if (desktopMode) {
      pillsWrap = overdueEl.querySelector(".cal-overdue-pills");
      if (!pillsWrap) return;
      pillsWrap.innerHTML = "";
      overdueTodos.forEach((todo) => {
        pillsWrap.appendChild(createDesktopTaskPill(todo, true));
      });
    } else {
      listEl = overdueEl.querySelector(".cal-overdue-list");
      if (listEl) {
        window.TaskUI.syncList(listEl, overdueTodos, validIdSet, null, { hideDueDate: false });
      }
    }
  }

  // ==========================================
  // ПК: СЕТКА МЕСЯЦА + ПАНЕЛЬ ДНЯ СПРАВА (MASTER-DETAIL)
  // ==========================================
  function createDesktopTaskPill(todo, showDueLabel = false) {
    const tone = getPriorityTone(todo);
    const isDone = Boolean(todo.done);
    const isOverdue = !isDone && Boolean(todo.due_date && (window.DateService ? window.DateService.isOverdue(todo.due_date, todo.due_time) : todo.due_date < getTodayKey()));
    const pill = document.createElement("div");
    pill.className = `cal-task-pill tone-${tone} ${isDone ? "is-done" : ""} ${isOverdue ? "is-overdue" : ""}`;
    pill.dataset.todoId = todo.id;
    pill.dataset.sourceDate = todo.due_date || "";
    pill.draggable = !isDone;
    pill.title = todo.text;

    const dueTag = showDueLabel && todo.due_date
      ? `<span class="cal-pill-due">${parseDateKey(todo.due_date).getDate()} ${MONTHS_GEN[parseDateKey(todo.due_date).getMonth()]}</span>`
      : (todo.due_time ? `<span class="cal-pill-time">${window.TagService.escapeHtml(todo.due_time)}</span>` : "");

    pill.innerHTML = `
      <button class="cal-pill-check tone-${tone} ${isDone ? "is-checked" : ""}" type="button" title="${isDone ? "Вернуть в активные" : "Отметить выполненным"}" aria-label="${isDone ? "Вернуть в активные" : "Отметить выполненным"}">${CHECK_SVG}</button>
      <span class="cal-pill-text">${window.TagService.escapeHtml(todo.text)}</span>
      ${dueTag}
    `;

    pill.querySelector(".cal-pill-check")?.addEventListener("click", (e) => {
      e.stopPropagation();
      ctx?.onToggleDone?.(todo);
    });

    pill.addEventListener("click", (e) => {
      e.stopPropagation();
      const targetDate = todo.due_date || getTodayKey();
      if (sideCollapsed) setSideCollapsed(false, false);
      selectDayOnDesktop(targetDate);
    });

    pill.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      window.TaskModalUI?.open?.(todo.id, { focusNote: false });
    });

    return pill;
  }

  function selectDayOnDesktop(dateKey, changeMonthIfNeeded = false) {
    if (!dateKey) return;
    if (changeMonthIfNeeded) {
      const d = parseDateKey(dateKey);
      viewYear = d.getFullYear();
      viewMonth = d.getMonth();
    }
    if (selectedDateKey !== dateKey) {
      closeQuickAdd(false);
    }
    selectedDateKey = dateKey;
    ctx?.onRequestRender?.();
  }

  function renderDesktopGrid(activeByDate, doneByDate) {
    if (!desktopGridEl) return;

    const todayKey = getTodayKey();
    const activeKey = ensureSelectedDate();
    const cells = getMonthCells(viewYear, viewMonth);

    const headHtml = WEEKDAYS_SHORT.map((d, idx) =>
      `<div class="cal-dow ${idx >= 5 ? "is-weekend" : ""}">${d}</div>`
    ).join("");

    desktopGridEl.innerHTML = `
      <div class="cal-weekdays">${headHtml}</div>
      <div class="cal-cells"></div>
    `;

    const cellsWrap = desktopGridEl.querySelector(".cal-cells");
    const frag = document.createDocumentFragment();

    cells.forEach((cell) => {
      const dayActive = activeByDate.get(cell.key) || [];
      const dayDone = doneByDate.get(cell.key) || [];
      const allDayTasks = [...dayActive, ...dayDone];
      const holiday = window.HolidayService?.getHoliday?.(cell.key) || null;
      const isToday = cell.key === todayKey;
      const isPast = cell.key < todayKey;
      const isSelected = activeKey === cell.key;

      const cellEl = document.createElement("div");
      cellEl.className = "cal-cell";
      if (!cell.isCurrentMonth) cellEl.classList.add("is-other-month");
      if (isToday) cellEl.classList.add("is-today");
      if (isPast && !isToday) cellEl.classList.add("is-past");
      if (cell.isWeekend) cellEl.classList.add("is-weekend");
      if (holiday) cellEl.classList.add("is-holiday");
      if (dayActive.length > 0) cellEl.classList.add("has-tasks");
      if (dayDone.length > 0) cellEl.classList.add("has-done");
      if (isSelected) cellEl.classList.add("is-selected");
      cellEl.dataset.date = cell.key;

      const dayLabel = cell.dayNum === 1
        ? `${cell.dayNum} ${MONTHS_GEN[cell.monthIdx]}`
        : String(cell.dayNum);

      const addBtnHtml = !isPast
        ? `<button class="cal-cell-add" type="button" title="Добавить задачу на ${cell.dayNum} ${MONTHS_GEN[cell.monthIdx]}" aria-label="Добавить задачу">${PLUS_SVG}</button>`
        : "";

      const holidayHtml = holiday
        ? `<div class="cal-cell-holiday" title="${window.TagService.escapeHtml(holiday)}">${HOLIDAY_DOT_HTML}<span>${window.TagService.escapeHtml(holiday)}</span></div>`
        : "";

      cellEl.innerHTML = `
        <div class="cal-cell-head">
          <button class="cal-day-num" type="button" title="${isToday ? "Сегодня • двойной клик — открыть на доске" : "Выбрать день (двойной клик — открыть на доске)"}">${dayLabel}</button>
          ${addBtnHtml}
        </div>
        ${holidayHtml}
        <div class="cal-cell-tasks"></div>
      `;

      const tasksBox = cellEl.querySelector(".cal-cell-tasks");
      const maxSlots = holiday ? MAX_DESKTOP_PILLS - 1 : MAX_DESKTOP_PILLS;
      const visiblePills = allDayTasks.slice(0, maxSlots);
      visiblePills.forEach((todo) => {
        tasksBox.appendChild(createDesktopTaskPill(todo, false));
      });

      const hiddenCount = allDayTasks.length - visiblePills.length;
      if (hiddenCount > 0) {
        const moreBtn = document.createElement("button");
        moreBtn.className = "cal-cell-more";
        moreBtn.type = "button";
        moreBtn.textContent = `+ ещё ${hiddenCount}`;
        moreBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (sideCollapsed) setSideCollapsed(false, false);
          selectDayOnDesktop(cell.key, !cell.isCurrentMonth);
        });
        tasksBox.appendChild(moreBtn);
      }

      cellEl.querySelector(".cal-day-num")?.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        window.BoardUI?.openDateInBoard?.(cell.key);
      });

      cellEl.querySelector(".cal-cell-add")?.addEventListener("click", (e) => {
        e.stopPropagation();
        openQuickAdd(cell.key);
      });

      cellEl.addEventListener("click", () => {
        selectDayOnDesktop(cell.key, !cell.isCurrentMonth);
      });

      frag.appendChild(cellEl);
    });

    cellsWrap.appendChild(frag);
  }

  function renderDesktopSidePanel(activeByDate, doneByDate, validIdSet) {
    if (!desktopSideEl) return;

    const activeKey = ensureSelectedDate();
    const todayKey = getTodayKey();
    const isPastDay = activeKey < todayKey;
    const holiday = window.HolidayService?.getHoliday?.(activeKey) || null;
    const dayActive = activeByDate.get(activeKey) || [];
    const dayDone = doneByDate.get(activeKey) || [];

    // Статистика и ближайшие задачи просматриваемого месяца
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-`;
    let monthActiveCount = 0;
    let monthDoneCount = 0;
    const monthUpcoming = [];

    activeByDate.forEach((arr, k) => {
      if (k.startsWith(monthPrefix)) {
        monthActiveCount += arr.length;
        arr.forEach((todo) => {
          if (k !== activeKey) monthUpcoming.push({ dateKey: k, todo });
        });
      }
    });
    doneByDate.forEach((arr, k) => {
      if (k.startsWith(monthPrefix)) monthDoneCount += arr.length;
    });

    monthUpcoming.sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0));

    if (!desktopSideEl.querySelector(".cal-side-card")) {
      desktopSideEl.innerHTML = `
        <div class="cal-side-card">
          <header class="cal-side-head">
            <div class="cal-side-title-group">
              <h3 class="cal-side-title"></h3>
              <span class="cal-side-count hidden">0</span>
            </div>
            <div class="cal-side-head-actions">
              <button class="cal-detail-board-btn" type="button" title="Открыть этот день на доске">
                <span>На доску</span>
                ${ARROW_RIGHT_SVG}
              </button>
              <button class="cal-side-collapse-btn" type="button" title="Свернуть панель дня" aria-label="Свернуть панель дня">
                ${SIDE_COLLAPSE_SVG}
              </button>
            </div>
          </header>

          <div class="cal-side-holiday hidden"></div>

          <div class="cal-side-body">
            <ul class="cal-side-list"></ul>
            <div class="cal-side-empty hidden"></div>

            <div class="cal-side-done-wrap hidden">
              <div class="cal-side-done-head">
                <span>Выполнено</span>
                <span class="cal-side-done-count">0</span>
              </div>
              <ul class="cal-side-done-list"></ul>
            </div>

            <div class="cal-side-upcoming hidden">
              <div class="cal-side-upcoming-head">
                <span>Ближайшие в месяце</span>
              </div>
              <div class="cal-side-upcoming-list"></div>
            </div>
          </div>

          <div class="cal-side-bottom">
            <div class="cal-side-footer"></div>
            <div class="cal-side-month-stats">
              <span class="cal-month-stat-label">В месяце:</span>
              <span class="cal-month-stat-pill is-active"><strong id="cal-pulse-active">0</strong> акт.</span>
              <span class="cal-month-stat-sep" aria-hidden="true">·</span>
              <span class="cal-month-stat-pill is-done"><strong id="cal-pulse-done">0</strong> вып.</span>
            </div>
          </div>
        </div>
      `;

      desktopSideEl.querySelector(".cal-detail-board-btn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        window.BoardUI?.openDateInBoard?.(ensureSelectedDate());
      });

      desktopSideEl.querySelector(".cal-side-collapse-btn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        setSideCollapsed(true, false);
      });
    }

    const pulseActive = desktopSideEl.querySelector("#cal-pulse-active");
    const pulseDone = desktopSideEl.querySelector("#cal-pulse-done");
    if (pulseActive) pulseActive.textContent = String(monthActiveCount);
    if (pulseDone) pulseDone.textContent = String(monthDoneCount);

    const titleEl = desktopSideEl.querySelector(".cal-side-title");
    const countEl = desktopSideEl.querySelector(".cal-side-count");
    const boardBtn = desktopSideEl.querySelector(".cal-detail-board-btn");
    const holidayEl = desktopSideEl.querySelector(".cal-side-holiday");
    const listEl = desktopSideEl.querySelector(".cal-side-list");
    const emptyEl = desktopSideEl.querySelector(".cal-side-empty");
    const doneWrap = desktopSideEl.querySelector(".cal-side-done-wrap");
    const doneCountEl = desktopSideEl.querySelector(".cal-side-done-count");
    const doneListEl = desktopSideEl.querySelector(".cal-side-done-list");
    const upcomingWrap = desktopSideEl.querySelector(".cal-side-upcoming");
    const upcomingList = desktopSideEl.querySelector(".cal-side-upcoming-list");
    const footerEl = desktopSideEl.querySelector(".cal-side-footer");

    if (titleEl) {
      titleEl.textContent = formatDayHeading(activeKey);
      titleEl.classList.toggle("is-today", activeKey === todayKey);
    }
    if (countEl) {
      const totalDay = dayActive.length + dayDone.length;
      countEl.textContent = String(totalDay);
      countEl.classList.toggle("hidden", totalDay === 0);
    }

    const weekStartKey = window.BoardUI?.getCurrentWeekStartKey?.() || todayKey;
    boardBtn?.classList.toggle("hidden", activeKey < weekStartKey);

    if (holidayEl) {
      if (holiday) {
        holidayEl.innerHTML = `${HOLIDAY_DOT_HTML}<span>${window.TagService.escapeHtml(holiday)}</span>`;
        holidayEl.classList.remove("hidden");
      } else {
        holidayEl.innerHTML = "";
        holidayEl.classList.add("hidden");
      }
    }

    if (listEl) {
      window.TaskUI.syncList(listEl, dayActive, validIdSet, null, { hideDueDate: true });
    }

    if (doneWrap && doneListEl) {
      doneWrap.classList.toggle("hidden", dayDone.length === 0);
      if (doneCountEl) doneCountEl.textContent = String(dayDone.length);
      window.TaskUI.syncList(doneListEl, dayDone, validIdSet, null, { hideDueDate: true });
    }

    if (emptyEl) {
      const showEmpty = dayActive.length === 0 && dayDone.length === 0;
      emptyEl.classList.toggle("hidden", !showEmpty);
      if (showEmpty) {
        emptyEl.textContent = isPastDay
          ? "В этот день задач не было"
          : "Свободный день";
      }
    }

    // Показываем компактный блок «Ближайшие в месяце», когда в выбранном дне нет активных задач
    if (upcomingWrap && upcomingList) {
      const shouldShowUpcoming = dayActive.length === 0 && monthUpcoming.length > 0;
      upcomingWrap.classList.toggle("hidden", !shouldShowUpcoming);
      if (shouldShowUpcoming) {
        upcomingList.innerHTML = "";
        monthUpcoming.slice(0, 4).forEach(({ dateKey, todo }) => {
          const d = parseDateKey(dateKey);
          const dateLabel = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
          const tone = getPriorityTone(todo);
          const isOver = dateKey < todayKey;
          const row = document.createElement("button");
          row.type = "button";
          row.className = `cal-upcoming-row tone-${tone} ${isOver ? "is-overdue" : ""}`;
          row.innerHTML = `
            <span class="cal-upcoming-bar" aria-hidden="true"></span>
            <span class="cal-upcoming-text">${window.TagService.escapeHtml(todo.text)}</span>
            <span class="cal-upcoming-date">${dateLabel}</span>
          `;
          row.addEventListener("click", () => selectDayOnDesktop(dateKey, false));
          upcomingList.appendChild(row);
        });
      }
    }

    mountQuickFooter(footerEl, activeKey);
  }

  // ==========================================
  // ТЕЛЕФОН: КОМПАКТНАЯ СЕТКА С ТОЧКАМИ + СПИСОК ВЫБРАННОГО ДНЯ
  // ==========================================
  function renderMobileMonth(activeByDate, doneByDate, validIdSet) {
    if (!mobileWrapEl) return;

    const todayKey = getTodayKey();
    const activeKey = ensureSelectedDate();
    const isPastDay = activeKey < todayKey;
    const holiday = window.HolidayService?.getHoliday?.(activeKey) || null;
    const cells = getMonthCells(viewYear, viewMonth);
    const dayActive = activeByDate.get(activeKey) || [];
    const dayDone = doneByDate.get(activeKey) || [];

    if (!mobileWrapEl.querySelector(".cal-mobile-grid")) {
      const dowHtml = WEEKDAYS_SHORT.map((d, idx) =>
        `<span class="cal-m-dow ${idx >= 5 ? "is-weekend" : ""}">${d}</span>`
      ).join("");

      mobileWrapEl.innerHTML = `
        <div class="cal-mobile-card">
          <div class="cal-m-weekdays">${dowHtml}</div>
          <div class="cal-mobile-grid"></div>
        </div>
        <section class="cal-mobile-agenda">
          <header class="cal-mobile-agenda-head">
            <div class="cal-mobile-agenda-title-wrap">
              <h2 class="cal-mobile-agenda-title"></h2>
              <span class="cal-mobile-agenda-count hidden">0</span>
            </div>
            <button class="cal-mobile-to-board" type="button">
              <span>На доску</span>
              ${ARROW_RIGHT_SVG}
            </button>
          </header>
          <div class="cal-mobile-holiday hidden"></div>
          <ul class="cal-mobile-list"></ul>
          <div class="cal-mobile-empty hidden"></div>
          <div class="cal-mobile-done-wrap hidden">
            <div class="cal-side-done-head">
              <span>Выполнено</span>
              <span class="cal-mobile-done-count">0</span>
            </div>
            <ul class="cal-mobile-done-list"></ul>
          </div>
          <div class="cal-mobile-footer"></div>
        </section>
      `;

      const cardEl = mobileWrapEl.querySelector(".cal-mobile-card");
      cardEl?.addEventListener("touchstart", (e) => {
        if (e.touches.length !== 1) return;
        swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }, { passive: true });

      cardEl?.addEventListener("touchend", (e) => {
        if (!swipeStart || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - swipeStart.x;
        const dy = e.changedTouches[0].clientY - swipeStart.y;
        swipeStart = null;
        if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          shiftMonth(dx < 0 ? 1 : -1);
        }
      }, { passive: true });

      mobileWrapEl.querySelector(".cal-mobile-to-board")?.addEventListener("click", () => {
        window.BoardUI?.openDateInBoard?.(ensureSelectedDate());
      });
    }

    const gridEl = mobileWrapEl.querySelector(".cal-mobile-grid");
    if (gridEl) {
      gridEl.innerHTML = "";
      const frag = document.createDocumentFragment();

      cells.forEach((cell) => {
        const listAct = activeByDate.get(cell.key) || [];
        const listDone = doneByDate.get(cell.key) || [];
        const cellHoliday = window.HolidayService?.getHoliday?.(cell.key) || null;
        const isToday = cell.key === todayKey;
        const isSelected = cell.key === activeKey;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cal-m-day";
        if (!cell.isCurrentMonth) btn.classList.add("is-other-month");
        if (isToday) btn.classList.add("is-today");
        if (isSelected) btn.classList.add("is-selected");
        if (cell.isWeekend) btn.classList.add("is-weekend");
        if (cellHoliday) btn.classList.add("is-holiday");
        if (listAct.length > 0) btn.classList.add("has-tasks");
        btn.dataset.date = cell.key;

        // Точки: сначала активные (по приоритету), затем приглушённая точка за выполненные, или точка праздника
        const dots = [];
        listAct.slice(0, 3).forEach((t) => {
          dots.push(`<span class="cal-m-dot tone-${getPriorityTone(t)}"></span>`);
        });
        if (dots.length < 3 && listDone.length > 0) {
          dots.push(`<span class="cal-m-dot is-done-dot"></span>`);
        }
        if (dots.length === 0 && cellHoliday) {
          dots.push(`<span class="cal-m-dot is-holiday-dot"></span>`);
        }

        btn.innerHTML = `
          <span class="cal-m-num">${cell.dayNum}</span>
          <span class="cal-m-dots">${dots.join("")}</span>
        `;

        btn.addEventListener("click", () => {
          if (!cell.isCurrentMonth) {
            viewYear = cell.date.getFullYear();
            viewMonth = cell.date.getMonth();
          }
          if (selectedDateKey !== cell.key) {
            closeQuickAdd(false);
          }
          selectedDateKey = cell.key;
          ctx?.onRequestRender?.();
        });

        frag.appendChild(btn);
      });

      gridEl.appendChild(frag);
    }

    const titleEl = mobileWrapEl.querySelector(".cal-mobile-agenda-title");
    const countEl = mobileWrapEl.querySelector(".cal-mobile-agenda-count");
    const toBoardBtn = mobileWrapEl.querySelector(".cal-mobile-to-board");
    const holidayEl = mobileWrapEl.querySelector(".cal-mobile-holiday");
    const listEl = mobileWrapEl.querySelector(".cal-mobile-list");
    const emptyEl = mobileWrapEl.querySelector(".cal-mobile-empty");
    const doneWrap = mobileWrapEl.querySelector(".cal-mobile-done-wrap");
    const doneCountEl = mobileWrapEl.querySelector(".cal-mobile-done-count");
    const doneListEl = mobileWrapEl.querySelector(".cal-mobile-done-list");
    const footerEl = mobileWrapEl.querySelector(".cal-mobile-footer");

    if (titleEl) titleEl.textContent = formatDayHeading(activeKey);
    if (countEl) {
      const totalDay = dayActive.length + dayDone.length;
      countEl.textContent = String(totalDay);
      countEl.classList.toggle("hidden", totalDay === 0);
    }

    const weekStartKey = window.BoardUI?.getCurrentWeekStartKey?.() || todayKey;
    toBoardBtn?.classList.toggle("hidden", activeKey < weekStartKey);

    if (holidayEl) {
      if (holiday) {
        holidayEl.innerHTML = `${HOLIDAY_DOT_HTML}<span>${window.TagService.escapeHtml(holiday)}</span>`;
        holidayEl.classList.remove("hidden");
      } else {
        holidayEl.innerHTML = "";
        holidayEl.classList.add("hidden");
      }
    }

    if (listEl) {
      window.TaskUI.syncList(listEl, dayActive, validIdSet, null, { hideDueDate: true });
    }

    if (doneWrap && doneListEl) {
      doneWrap.classList.toggle("hidden", dayDone.length === 0);
      if (doneCountEl) doneCountEl.textContent = String(dayDone.length);
      window.TaskUI.syncList(doneListEl, dayDone, validIdSet, null, { hideDueDate: true });
    }

    if (emptyEl) {
      const showEmpty = dayActive.length === 0 && dayDone.length === 0;
      emptyEl.classList.toggle("hidden", !showEmpty);
      if (showEmpty) {
        emptyEl.textContent = isPastDay ? "В этот день задач не было" : "Нет задач на этот день";
      }
    }

    mountQuickFooter(footerEl, activeKey);
  }

  // ==========================================
  // DRAG & DROP ПОЛОСОК МЕЖДУ ДНЯМИ НА ПК
  // ==========================================
  function setupDragAndDrop() {
    if (!rootEl) return;

    rootEl.addEventListener("dragstart", (e) => {
      if (!isDesktop()) return;
      const pill = e.target.closest?.(".cal-task-pill");
      if (!pill || pill.classList.contains("is-done")) {
        e.preventDefault();
        return;
      }
      if (e.target.closest?.("button")) {
        e.preventDefault();
        return;
      }
      dragTodoId = pill.dataset.todoId || null;
      dragSourceDate = pill.dataset.sourceDate || null;
      if (e.dataTransfer && dragTodoId) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", dragTodoId);
      }
      requestAnimationFrame(() => pill.classList.add("is-dragging"));
    });

    rootEl.addEventListener("dragover", (e) => {
      if (!dragTodoId) return;
      const cell = e.target.closest?.(".cal-cell");
      if (!cell) return;

      desktopGridEl?.querySelectorAll(".cal-cell.is-drop-target").forEach((c) => {
        if (c !== cell) c.classList.remove("is-drop-target");
      });

      if (cell.dataset.date === dragSourceDate) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      cell.classList.add("is-drop-target");
    });

    rootEl.addEventListener("dragleave", (e) => {
      if (!dragTodoId) return;
      if (!rootEl.contains(e.relatedTarget)) {
        desktopGridEl?.querySelectorAll(".cal-cell.is-drop-target").forEach((c) => c.classList.remove("is-drop-target"));
      }
    });

    rootEl.addEventListener("drop", async (e) => {
      if (!dragTodoId) return;
      const cell = e.target.closest?.(".cal-cell");
      desktopGridEl?.querySelectorAll(".cal-cell.is-drop-target").forEach((c) => c.classList.remove("is-drop-target"));
      rootEl.querySelectorAll(".cal-task-pill.is-dragging").forEach((p) => p.classList.remove("is-dragging"));

      const todoId = dragTodoId;
      const srcDate = dragSourceDate;
      dragTodoId = null;
      dragSourceDate = null;

      if (!cell) return;
      e.preventDefault();
      const targetDate = cell.dataset.date;
      if (targetDate && targetDate !== srcDate) {
        await ctx?.onMoveTodoToDate?.(todoId, targetDate);
      }
    });

    rootEl.addEventListener("dragend", () => {
      dragTodoId = null;
      dragSourceDate = null;
      desktopGridEl?.querySelectorAll(".cal-cell.is-drop-target").forEach((c) => c.classList.remove("is-drop-target"));
      rootEl.querySelectorAll(".cal-task-pill.is-dragging").forEach((p) => p.classList.remove("is-dragging"));
    });
  }

  // ==========================================
  // ОСНОВНОЙ РЕНДЕР И ЖИЗНЕННЫЙ ЦИКЛ
  // ==========================================
  function renderMonth(visibleTodos, validIdSet, completedTodos = []) {
    if (!rootEl) return;

    lastVisibleTodos = visibleTodos;
    lastCompletedTodos = completedTodos;
    lastValidIdSet = validIdSet;
    rootEl.classList.remove("hidden");

    const { activeByDate, doneByDate, overdue } = groupTodosByDate(visibleTodos, completedTodos);
    renderOverdueStrip(overdue, validIdSet);

    if (isDesktop()) {
      mainColEl?.classList.remove("hidden");
      desktopGridEl?.classList.remove("hidden");
      mobileWrapEl?.classList.add("hidden");
      syncSidePanelVisibility();
      renderDesktopGrid(activeByDate, doneByDate);
      if (!sideCollapsed) {
        renderDesktopSidePanel(activeByDate, doneByDate, validIdSet);
      }
    } else {
      desktopGridEl?.classList.add("hidden");
      syncSidePanelVisibility();
      mainColEl?.classList.toggle("hidden", overdue.length === 0);
      mobileWrapEl?.classList.remove("hidden");
      renderMobileMonth(activeByDate, doneByDate, validIdSet);
    }

    syncHeaderNav();
  }

  function hideMonth() {
    closeQuickAdd(false);
    if (rootEl) {
      rootEl.classList.add("hidden");
    }
    if (desktopGridEl && desktopGridEl.children.length > 0) {
      desktopGridEl.innerHTML = "";
    }
    if (desktopSideEl && desktopSideEl.children.length > 0) {
      desktopSideEl.innerHTML = "";
    }
    if (mobileWrapEl && mobileWrapEl.children.length > 0) {
      mobileWrapEl.innerHTML = "";
    }
    if (overdueEl && overdueEl.children.length > 0) {
      overdueEl.innerHTML = "";
      overdueEl.classList.add("hidden");
    }
    document.body.classList.remove("is-month-view");
  }

  function resetState() {
    const today = getTodayDate();
    viewYear = today.getFullYear();
    viewMonth = today.getMonth();
    selectedDateKey = null;
    overdueOpen = false;
    hideMonth();
  }

  function init(context) {
    ctx = context;
    rootEl = document.getElementById("upcoming-calendar");
    mainColEl = document.getElementById("cal-main-col");
    overdueEl = document.getElementById("cal-overdue-strip");
    desktopGridEl = document.getElementById("cal-desktop-grid");
    desktopSideEl = document.getElementById("cal-desktop-side");
    sideToggleBtn = document.getElementById("cal-side-toggle");
    mobileWrapEl = document.getElementById("cal-mobile-wrap");

    sideToggleBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      setSideCollapsed(!sideCollapsed, false);
    });
    syncSidePanelVisibility();

    window.HistoryManager?.registerProvider?.("calendarMonth", {
      capture: (base) => {
        if (base.page === "tasks" && base.status === "upcoming" && window.BoardUI?.getMode?.() === "month") {
          return { year: viewYear, month: viewMonth };
        }
        return null;
      },
      apply: (val, snap) => {
        if (
          val &&
          typeof val.year === "number" &&
          typeof val.month === "number" &&
          snap?.page === "tasks" &&
          snap?.status === "upcoming"
        ) {
          viewYear = val.year;
          viewMonth = val.month;
          const today = getTodayDate();
          if (viewYear === today.getFullYear() && viewMonth === today.getMonth()) {
            selectedDateKey = getTodayKey();
          } else {
            selectedDateKey = toDateKey(new Date(viewYear, viewMonth, 1));
          }
        }
      }
    });

    setupDragAndDrop();

    window.addEventListener("resize", () => {
      if (!rootEl || rootEl.classList.contains("hidden")) return;
      ctx?.onRequestRender?.();
    });

    // Автосохранение при клике/тапе мимо быстрой формы
    document.addEventListener("pointerdown", (e) => {
      outsideTapStart = null;
      if (!rootEl || rootEl.classList.contains("hidden") || !quickAddOpen) return;

      const inAuxiliaryOverlay = Boolean(
        document.getElementById("tag-popover")?.contains(e.target) ||
        document.getElementById("priority-popover")?.contains(e.target) ||
        document.getElementById("date-popover")?.contains(e.target) ||
        document.getElementById("tag-modal")?.contains(e.target) ||
        document.getElementById("board-jump-popover")?.contains(e.target)
      );
      if (inAuxiliaryOverlay) return;

      const active = getActiveQuickContainer();
      const form = active?.footerEl?.querySelector(".board-quick-form");
      if (form && !form.contains(e.target)) {
        outsideTapStart = { x: e.clientX, y: e.clientY };
      }
    });

    document.addEventListener("pointerup", (e) => {
      if (!outsideTapStart) return;
      const { x, y } = outsideTapStart;
      outsideTapStart = null;
      if (Math.hypot(e.clientX - x, e.clientY - y) <= 12) {
        commitOrCloseOutsideQuick();
      }
    });

    document.addEventListener("pointercancel", () => {
      outsideTapStart = null;
    });
  }

  return {
    init,
    renderMonth,
    hideMonth,
    shiftMonth,
    goToToday,
    jumpToDate,
    jumpToMonth,
    getViewMonthYear,
    getAnchorDateKey,
    closeQuickAdd,
    openQuickAddFromHotkey,
    resetState
  };
})();
