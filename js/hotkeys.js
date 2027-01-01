// ==========================================
// МОДУЛЬ ПОЛЬЗОВАТЕЛЬСКИХ НАСТРОЕК (UserPrefs) И ГОРЯЧИХ КЛАВИШ (HotkeyManager — v1.10.1)
// Единый фундамент для персонализации интерфейса и будущего редактора биндов в Настройках.
// Все сочетания работают по физическим кодам клавиш (e.code) на любой раскладке (EN/RU/UA).
// ==========================================
window.UserPrefs = (() => {
  const STORAGE_KEY = "todo_user_prefs_v1";
  const DEFAULTS = {
    sidebarCollapsed: false,
    sidebarWidth: 268,
    sidebarSide: "left", // "left" | "right"
    sortBy: "default",   // "default" | "priority" | "due" | "newest" | "oldest" | "alpha"
    homeTab: "active",       // "active" | "today"
    overdueMode: "soft",     // "time" (сразу красная) | "soft" (жёлтая до полуночи) | "date" (только по суткам)
    pinPlacement: "shelf",   // "shelf" (полка + в дне) | "top" (общий блок сверху) | "per-day" (только в дне)
    pinnedShelfCollapsed: false,
    cardActions: { tag: false, note: true, due: false, priority: false },
    cardActionsCustomized: false,
    hotkeys: {}              // переопределения горячих клавиш под будущий редактор
  };

  let cache = load();

  function load() {
    let parsed = {};
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) parsed = JSON.parse(raw) || {};
    } catch {}

    // Мягкая миграция старого ключа sidebar_collapsed
    if (parsed.sidebarCollapsed === undefined) {
      try {
        const legacy = localStorage.getItem("sidebar_collapsed");
        if (legacy === "true" || legacy === "false") {
          parsed.sidebarCollapsed = legacy === "true";
        }
      } catch {}
    }

    const hasCustomCardActions = parsed.cardActionsCustomized === true &&
      parsed.cardActions && typeof parsed.cardActions === "object";

    return {
      ...DEFAULTS,
      ...parsed,
      cardActionsCustomized: hasCustomCardActions,
      cardActions: hasCustomCardActions
        ? { ...DEFAULTS.cardActions, ...parsed.cardActions }
        : { ...DEFAULTS.cardActions },
      hotkeys: parsed.hotkeys && typeof parsed.hotkeys === "object" ? { ...parsed.hotkeys } : {}
    };
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
      localStorage.setItem("sidebar_collapsed", cache.sidebarCollapsed ? "true" : "false");
    } catch {}
  }

  function get(key) {
    return cache[key] !== undefined ? cache[key] : DEFAULTS[key];
  }

  function set(key, value) {
    cache = { ...cache, [key]: value };
    persist();
    return cache[key];
  }

  function getAll() {
    return { ...cache, hotkeys: { ...cache.hotkeys } };
  }

  return { DEFAULTS, get, set, getAll };
})();

window.HotkeyManager = (() => {
  const isMac = /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || "");

  // Реестр всех поддерживаемых действий (готов для UI переназначения в Настройках)
  const ACTIONS = [
    {
      id: "search",
      group: "Поиск и задачи",
      label: "Поиск задач",
      defaultCombo: { code: "KeyK", ctrl: true, alt: false, shift: false },
      altCombo: { code: "Slash", ctrl: false, alt: false, shift: false },
      allowInEditable: true
    },
    {
      id: "newTask",
      group: "Поиск и задачи",
      label: "Новая задача",
      defaultCombo: { code: "KeyN", ctrl: false, alt: false, shift: false }
    },
    {
      id: "undo",
      group: "Поиск и задачи",
      label: "Отменить последнее действие",
      defaultCombo: { code: "KeyZ", ctrl: true, alt: false, shift: false }
    },
    {
      id: "goToday",
      group: "Навигация",
      label: "Открыть «Сегодня»",
      defaultCombo: { code: "Digit1", ctrl: false, alt: true, shift: false },
      desktopOnly: true
    },
    {
      id: "goUpcoming",
      group: "Навигация",
      label: "Открыть «Предстоящие»",
      defaultCombo: { code: "Digit2", ctrl: false, alt: true, shift: false },
      desktopOnly: true
    },
    {
      id: "goActive",
      group: "Навигация",
      label: "Открыть «Активные»",
      defaultCombo: { code: "Digit3", ctrl: false, alt: true, shift: false },
      desktopOnly: true
    },
    {
      id: "goAll",
      group: "Навигация",
      label: "Открыть «Все задачи»",
      defaultCombo: { code: "Digit4", ctrl: false, alt: true, shift: false },
      desktopOnly: true
    },
    {
      id: "goDone",
      group: "Навигация",
      label: "Открыть «Выполненные»",
      defaultCombo: { code: "Digit5", ctrl: false, alt: true, shift: false },
      desktopOnly: true
    },
    {
      id: "goSettings",
      group: "Навигация",
      label: "Открыть / закрыть Настройки",
      defaultCombo: { code: "KeyS", ctrl: false, alt: true, shift: false },
      desktopOnly: true
    },
    {
      id: "viewList",
      group: "Режимы «Предстоящих»",
      label: "Вид «Список»",
      defaultCombo: { code: "Digit1", ctrl: false, alt: false, shift: false }
    },
    {
      id: "viewBoard",
      group: "Режимы «Предстоящих»",
      label: "Вид «Доска»",
      defaultCombo: { code: "Digit2", ctrl: false, alt: false, shift: false }
    },
    {
      id: "viewMonth",
      group: "Режимы «Предстоящих»",
      label: "Вид «Месяц»",
      defaultCombo: { code: "Digit3", ctrl: false, alt: false, shift: false }
    },
    {
      id: "toggleSidebar",
      group: "Интерфейс",
      label: "Свернуть / развернуть панель",
      defaultCombo: { code: "KeyB", ctrl: true, alt: false, shift: false },
      allowInEditable: true,
      desktopOnly: true
    },
    {
      id: "mirrorSidebar",
      group: "Интерфейс",
      label: "Перенести панель (Слева ⇄ Справа)",
      defaultCombo: { code: "KeyB", ctrl: true, alt: false, shift: true },
      allowInEditable: true,
      desktopOnly: true
    },
    {
      id: "showHotkeys",
      group: "Интерфейс",
      label: "Шпаргалка горячих клавиш",
      defaultCombo: { code: "Slash", ctrl: false, alt: false, shift: true },
      desktopOnly: true
    }
  ];

  const CODE_LABELS = {
    Slash: "/",
    Backslash: "\\",
    BracketLeft: "[",
    BracketRight: "]",
    Comma: ",",
    Period: ".",
    Minus: "-",
    Equal: "=",
    Escape: "Esc",
    Enter: "Enter",
    Space: "Space"
  };

  let ctx = null;
  let initialized = false;

  function getOverrides() {
    return window.UserPrefs?.get("hotkeys") || {};
  }

  function getCombo(actionId) {
    const action = ACTIONS.find((a) => a.id === actionId);
    if (!action) return null;
    const custom = getOverrides()[actionId];
    return custom && custom.code ? custom : action.defaultCombo;
  }

  function getBindings() {
    return ACTIONS.map((action) => ({
      ...action,
      combo: getCombo(action.id)
    }));
  }

  function setBinding(actionId, combo) {
    if (!ACTIONS.some((a) => a.id === actionId) || !combo?.code) return;
    const overrides = { ...getOverrides(), [actionId]: {
      code: String(combo.code),
      ctrl: Boolean(combo.ctrl),
      alt: Boolean(combo.alt),
      shift: Boolean(combo.shift)
    } };
    window.UserPrefs?.set("hotkeys", overrides);
    renderCheatsheet();
  }

  function resetBindings() {
    window.UserPrefs?.set("hotkeys", {});
    renderCheatsheet();
  }

  function formatKeyCode(code) {
    if (!code) return "";
    if (CODE_LABELS[code]) return CODE_LABELS[code];
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    return code;
  }

  function formatComboParts(combo) {
    if (!combo || !combo.code) return [];
    const parts = [];
    if (combo.ctrl) parts.push(isMac ? "⌘" : "Ctrl");
    if (combo.alt) parts.push(isMac ? "⌥" : "Alt");
    if (combo.shift) {
      if (combo.code === "Slash" && !combo.ctrl && !combo.alt) {
        return ["?"];
      }
      parts.push("Shift");
    }
    parts.push(formatKeyCode(combo.code));
    return parts;
  }

  function matchesCombo(e, combo) {
    if (!combo || !combo.code) return false;
    const ctrlPressed = Boolean(e.ctrlKey || e.metaKey);
    return (
      e.code === combo.code &&
      ctrlPressed === Boolean(combo.ctrl) &&
      Boolean(e.altKey) === Boolean(combo.alt) &&
      Boolean(e.shiftKey) === Boolean(combo.shift)
    );
  }

  function isEditableElement(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }

  function renderCheatsheet() {
    const body = document.getElementById("hotkeys-modal-list");
    if (!body) return;

    const groups = new Map();
    getBindings().forEach((item) => {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    });

    const escRowHtml = `
      <div class="hotkey-row">
        <span class="hotkey-label">Закрыть окно / отменить ввод</span>
        <span class="hotkey-keys"><kbd class="kbd-pill">Esc</kbd></span>
      </div>
      <div class="hotkey-row">
        <span class="hotkey-label">Назад / вперёд по разделам</span>
        <span class="hotkey-keys"><kbd class="kbd-pill">Mouse 4</kbd><kbd class="kbd-pill">Mouse 5</kbd></span>
      </div>
    `;

    let html = "";
    groups.forEach((items, groupName) => {
      const rows = items.map((item) => {
        const primary = formatComboParts(item.combo)
          .map((p) => `<kbd class="kbd-pill">${p}</kbd>`)
          .join('<span class="kbd-plus">+</span>');
        const alt = item.altCombo
          ? `<span class="kbd-or">или</span>` + formatComboParts(item.altCombo)
              .map((p) => `<kbd class="kbd-pill">${p}</kbd>`)
              .join('<span class="kbd-plus">+</span>')
          : "";
        return `
          <div class="hotkey-row">
            <span class="hotkey-label">${item.label}</span>
            <span class="hotkey-keys">${primary}${alt}</span>
          </div>
        `;
      }).join("");

      html += `
        <div class="hotkey-group">
          <p class="hotkey-group-title">${groupName}</p>
          <div class="hotkey-group-rows">${rows}${groupName === "Интерфейс" ? escRowHtml : ""}</div>
        </div>
      `;
    });

    body.innerHTML = html;
  }

  function handleKeydown(e) {
    if (!ctx) return;

    if (e.key === "Escape") {
      if (e.repeat) return;
      ctx.onEscape?.(e);
      return;
    }

    // Защита от «залипания» при удержании клавиши
    if (e.repeat) return;

    // Enter на экране авторизации
    if (e.key === "Enter" && ctx.onAuthEnter?.(e)) {
      return;
    }

    if (!ctx.isAppActive?.()) return;

    const inEditable = isEditableElement(document.activeElement);
    const modalOpen = Boolean(ctx.isAnyModalOpen?.());
    const desktop = Boolean(ctx.isDesktop?.());

    for (const action of ACTIONS) {
      if (action.desktopOnly && !desktop) continue;

      const primary = getCombo(action.id);
      const hitPrimary = matchesCombo(e, primary);
      const hitAlt = !hitPrimary && action.altCombo ? matchesCombo(e, action.altCombo) : false;

      if (!hitPrimary && !hitAlt) continue;

      const usedCombo = hitPrimary ? primary : action.altCombo;
      const hasModifier = Boolean(usedCombo.ctrl || usedCombo.alt);
      if (inEditable && (!action.allowInEditable || !hasModifier)) continue;

      if (modalOpen) {
        if (action.id === "showHotkeys" && ctx.isHotkeysModalOpen?.()) {
          e.preventDefault();
          ctx.onAction?.(action.id, e);
        }
        continue;
      }

      const handled = ctx.onAction?.(action.id, e);
      if (handled !== false) {
        e.preventDefault();
        return;
      }
    }
  }

  function init(context) {
    ctx = context;
    renderCheatsheet();
    if (!initialized) {
      initialized = true;
      document.addEventListener("keydown", handleKeydown);
    }
  }

  return {
    init,
    getBindings,
    setBinding,
    resetBindings,
    formatComboParts,
    renderCheatsheet
  };
})();
