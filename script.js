// ==========================================
// 1. ОПРЕДЕЛЕНИЕ УСТРОЙСТВА (ПК / ТЕЛЕФОН)
// ==========================================
const DeviceManager = {
  DESKTOP_MIN_WIDTH: 900,
  current: "mobile",
  listeners: [],

  detect() {
    const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const shortSide = Math.min(window.innerWidth, window.innerHeight);
    if (isCoarsePointer && shortSide < 600) {
      return "mobile";
    }
    return window.innerWidth >= this.DESKTOP_MIN_WIDTH ? "desktop" : "mobile";
  },

  apply() {
    const next = this.detect();
    const changed = next !== this.current;
    this.current = next;

    document.body.classList.toggle("device-desktop", next === "desktop");
    document.body.classList.toggle("device-mobile", next === "mobile");
    document.body.dataset.device = next;

    if (changed) {
      this.listeners.forEach(fn => fn(next));
    }
  },

  isDesktop() {
    return this.current === "desktop";
  },

  onChange(fn) {
    this.listeners.push(fn);
  },

  init() {
    this.apply();
    window.addEventListener("resize", () => this.apply());
    window.addEventListener("orientationchange", () => this.apply());
  }
};

DeviceManager.init();

// ==========================================
// 2. ЕДИНЫЙ СЛОЙ ХРАНЕНИЯ ДАННЫХ (DataStore)
// ==========================================
const hasCloud = typeof window.fbAuth !== "undefined" && typeof window.fbDb !== "undefined";
if (hasCloud) {
  window.fbAuth.languageCode = "ru";
}

function userTodosRef(userId) {
  return window.fbDb.collection("users").doc(userId).collection("todos");
}

function userTagsRef(userId) {
  return window.fbDb.collection("users").doc(userId).collection("tags");
}

const DataStore = {
  getLocalTodos() {
    return JSON.parse(localStorage.getItem("guest_todos") || "[]");
  },
  saveLocalTodos(items) {
    localStorage.setItem("guest_todos", JSON.stringify(items));
  },
  getLocalTags() {
    return JSON.parse(localStorage.getItem("guest_tags") || "[]");
  },
  saveLocalTags(items) {
    localStorage.setItem("guest_tags", JSON.stringify(items));
  },

  async fetchTodos(isGuest, userId) {
    if (isGuest || !hasCloud || !userId) {
      return this.getLocalTodos().map(window.TaskService.normalizeTodo);
    }
    try {
      const snap = await userTodosRef(userId).orderBy("created_at", "desc").get();
      return snap.docs.map(doc => window.TaskService.normalizeTodo({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error("Ошибка загрузки задач:", error);
      return [];
    }
  },

  async createTodo(text, tagIds, dueDate, priority, isGuest, userId, dueTime = null) {
    const cleanTagIds = Array.isArray(tagIds) ? tagIds.filter(Boolean) : (tagIds ? [tagIds] : []);
    const cleanPriority = window.PriorityService ? window.PriorityService.normalize(priority) : (priority ?? null);
    const cleanDueDate = dueDate || null;
    const cleanDueTime = cleanDueDate && window.DateService ? window.DateService.normalizeTime(dueTime) : null;
    const payload = {
      text,
      done: false,
      created_at: new Date().toISOString(),
      updated_at: null,
      done_at: null,
      tag_ids: cleanTagIds,
      tag_id: cleanTagIds[0] || null,
      notes: "",
      pinned: false,
      priority: cleanPriority,
      order: null,
      due_date: cleanDueDate,
      due_time: cleanDueTime
    };

    if (isGuest || !hasCloud || !userId) {
      const newTodo = {
        id: "local_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        ...payload
      };
      const current = this.getLocalTodos();
      current.unshift(newTodo);
      this.saveLocalTodos(current);
      return newTodo;
    }

    try {
      const ref = await userTodosRef(userId).add(payload);
      return { id: ref.id, ...payload };
    } catch (error) {
      console.error("Ошибка создания задачи:", error);
      return null;
    }
  },

  async updateTodo(id, fields, isGuest, currentTodos, userId) {
    if (isGuest || !hasCloud || !userId) {
      this.saveLocalTodos(currentTodos);
      return;
    }
    try {
      await userTodosRef(userId).doc(id).update(fields);
    } catch (error) {
      console.error("Ошибка обновления задачи:", error);
    }
  },

  async removeTodo(id, isGuest, currentTodos, userId) {
    if (isGuest || !hasCloud || !userId) {
      this.saveLocalTodos(currentTodos);
      return;
    }
    try {
      await userTodosRef(userId).doc(id).delete();
    } catch (error) {
      console.error("Ошибка удаления задачи:", error);
    }
  },

  async clearCompletedTodos(doneIds, isGuest, remainingTodos, userId) {
    if (isGuest || !hasCloud || !userId) {
      this.saveLocalTodos(remainingTodos);
      return;
    }
    if (!doneIds.length) return;
    try {
      const batch = window.fbDb.batch();
      const col = userTodosRef(userId);
      doneIds.forEach(id => batch.delete(col.doc(id)));
      await batch.commit();
    } catch (error) {
      console.error("Ошибка очистки выполненных:", error);
    }
  },

  async fetchTags(isGuest, userId) {
    if (isGuest || !hasCloud || !userId) {
      return this.getLocalTags().map(window.TagService.normalizeTag);
    }
    try {
      const snap = await userTagsRef(userId).orderBy("created_at", "asc").get();
      return snap.docs.map(doc => window.TagService.normalizeTag({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error("Ошибка загрузки тегов:", error);
      return [];
    }
  },

  async saveTag(tagPayload, editingId, isGuest, userId) {
    const cleanPayload = {
      name: String(tagPayload.name || "").trim(),
      color: window.TagService.sanitizeColor(tagPayload.color),
      icon: tagPayload.icon || "dot"
    };

    if (isGuest || !hasCloud || !userId) {
      const localTags = this.getLocalTags();
      if (editingId) {
        const updated = localTags.map(t => t.id === editingId ? { ...t, ...cleanPayload } : t);
        this.saveLocalTags(updated);
        return window.TagService.normalizeTag(updated.find(t => t.id === editingId));
      } else {
        const created = window.TagService.normalizeTag({
          id: "tag_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
          ...cleanPayload,
          created_at: new Date().toISOString()
        });
        localTags.push(created);
        this.saveLocalTags(localTags);
        return created;
      }
    }

    try {
      if (editingId) {
        await userTagsRef(userId).doc(editingId).update(cleanPayload);
        return window.TagService.normalizeTag({ id: editingId, ...cleanPayload });
      } else {
        const createdAt = new Date().toISOString();
        const ref = await userTagsRef(userId).add({
          ...cleanPayload,
          created_at: createdAt
        });
        return window.TagService.normalizeTag({ id: ref.id, ...cleanPayload, created_at: createdAt });
      }
    } catch (error) {
      console.error("Ошибка сохранения тега:", error);
      return null;
    }
  },

  async removeTag(tagId, isGuest, userId) {
    if (isGuest || !hasCloud || !userId) {
      const localTags = this.getLocalTags().filter(t => t.id !== tagId);
      this.saveLocalTags(localTags);
      const localTodos = this.getLocalTodos().map(t => {
        const nextIds = window.TagService.getTodoTagIds(t).filter(id => id !== tagId);
        return { ...t, tag_ids: nextIds, tag_id: nextIds[0] || null };
      });
      this.saveLocalTodos(localTodos);
      return;
    }

    try {
      const batch = window.fbDb.batch();
      const [arraySnap, legacySnap] = await Promise.all([
        userTodosRef(userId).where("tag_ids", "array-contains", tagId).get(),
        userTodosRef(userId).where("tag_id", "==", tagId).get()
      ]);

      const visited = new Set();
      [...arraySnap.docs, ...legacySnap.docs].forEach((doc) => {
        if (visited.has(doc.id)) return;
        visited.add(doc.id);
        const data = doc.data();
        const nextIds = window.TagService.getTodoTagIds(data).filter(id => id !== tagId);
        batch.update(doc.ref, { tag_ids: nextIds, tag_id: nextIds[0] || null });
      });

      batch.delete(userTagsRef(userId).doc(tagId));
      await batch.commit();
    } catch (error) {
      console.error("Ошибка удаления тега:", error);
    }
  }
};

// ==========================================
// 3. DOM-ЭЛЕМЕНТЫ И СОСТОЯНИЕ ПРИЛОЖЕНИЯ
// ==========================================
const loadingScreen = document.getElementById("loading-screen");
const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const authTabs = document.querySelectorAll(".auth-tab");
const authEmail = document.getElementById("auth-email");
const authPassword = document.getElementById("auth-password");
const authSubmit = document.getElementById("auth-submit");
const authGoogle = document.getElementById("auth-google");
const authError = document.getElementById("auth-error");

const input = document.getElementById("todo-input");
const addBtn = document.getElementById("add-btn");
const list = document.getElementById("todo-list");
const clearBtn = document.getElementById("clear-btn");
const statTotal = document.getElementById("stat-total");
const statDone = document.getElementById("stat-done");
const statLeft = document.getElementById("stat-left");
const footerMsg = document.getElementById("footer-msg");
const filterBtns = document.querySelectorAll(".filter-btn");

const navBtns = document.querySelectorAll(".nav-btn");
const pageTasks = document.getElementById("page-tasks");
const pageSettings = document.getElementById("page-settings");
const themeBtns = document.querySelectorAll(".theme-btn[data-theme]");
const settingsLogoutBtn = document.getElementById("settings-logout-btn");
const forgotPasswordBtn = document.getElementById("forgot-password-btn");
const resetPasswordModal = document.getElementById("reset-password-modal");
const resetEmailInput = document.getElementById("reset-email-input");
const resetPasswordStatus = document.getElementById("reset-password-status");
const resetSendBtn = document.getElementById("reset-send-btn");
const resetCancelBtn = document.getElementById("reset-cancel-btn");
const settingsPasswordDesc = document.getElementById("settings-password-desc");
const settingsResetPasswordBtn = document.getElementById("settings-reset-password-btn");
const settingsPasswordStatus = document.getElementById("settings-password-status");

// Элементы десктопного сайдбара и меню профиля
const desktopViewTitle = document.getElementById("desktop-view-title");
const sidebarCollapseBtn = document.getElementById("sidebar-collapse-btn");
const sidebarCountToday = document.getElementById("sidebar-count-today");
const sidebarCountUpcoming = document.getElementById("sidebar-count-upcoming");
const sidebarCountActive = document.getElementById("sidebar-count-active");
const sidebarCountAll = document.getElementById("sidebar-count-all");
const sidebarCountDone = document.getElementById("sidebar-count-done");

const searchInput = document.getElementById("search-input");
const searchClearBtn = document.getElementById("search-clear-btn");
const searchKbdHint = document.getElementById("search-kbd-hint");
const mobileSearchToggle = document.getElementById("mobile-search-toggle");
const mobileSearchBar = document.getElementById("mobile-search-bar");
const mobileSearchInput = document.getElementById("mobile-search-input");
const mobileSearchClearBtn = document.getElementById("mobile-search-clear-btn");
const sidebarAvatar = document.getElementById("sidebar-avatar");
const sidebarStatusDot = document.getElementById("sidebar-status-dot");
const sidebarUserEmail = document.getElementById("sidebar-user-email");
const sidebarUserStatus = document.getElementById("sidebar-user-status");
const sidebarUserCard = document.getElementById("sidebar-user-card");
const profilePopover = document.getElementById("profile-popover");
const dockSettingsBtn = document.getElementById("dock-settings-btn");
const dockUpdateDot = document.getElementById("dock-update-dot");
const mobileSettingsBtn = document.getElementById("mobile-settings-btn");
const mobileSettingsBackBtn = document.getElementById("mobile-settings-back-btn");
const mobileUpdateDot = document.getElementById("mobile-update-dot");
const popoverAccountEmail = document.getElementById("popover-account-email");
const popoverAccountSub = document.getElementById("popover-account-sub");
const popoverChangelogBtn = document.getElementById("popover-changelog-btn");
const popoverThemeLabel = document.getElementById("popover-theme-label");
const popoverAuthBtn = document.getElementById("popover-auth-btn");
const popoverAuthLabel = document.getElementById("popover-auth-label");

let todos = [];
let tags = [];
let activePage = "tasks";
let filterState = window.FilterEngine.createState();
let composerTagIds = [];
let composerTagsDirty = false;
let composerDueDate = null;
let composerDueTime = null;
let composerDueDirty = false;
let composerPriority = null;

let activeTab = "login";
let currentUser = null;
let isGuest = false;
let savedLoginEmail = "";
let visibleCount = 25;
const recentlyCompletedIds = new Set();
const actionUndoStack = [];
let isApplyingUndo = false;

let unsubTodos = null;
let unsubTags = null;

// ==========================================
// 4. САЙДБАР (MINI-RAIL), МЕНЮ ПРОФИЛЯ, ТЕМА И НАВИГАЦИЯ
// ==========================================
const sidebarEl = document.getElementById("desktop-sidebar");
const sidebarResizeHandle = document.getElementById("sidebar-resize-handle");
const sidebarSideBtn = document.getElementById("sidebar-side-btn");
const sidebarHomeBtn = document.getElementById("sidebar-home-btn");
const mobileHomeBtn = document.getElementById("mobile-home-btn");
const popoverSidebarSideBtn = document.getElementById("popover-sidebar-side-btn");
const popoverSidebarSideLabel = document.getElementById("popover-sidebar-side-label");
const popoverHotkeysBtn = document.getElementById("popover-hotkeys-btn");
const settingsHotkeysBtn = document.getElementById("settings-hotkeys-btn");
const sidebarSideOptBtns = document.querySelectorAll(".sidebar-side-opt[data-sidebar-side]");
const hotkeysModal = document.getElementById("hotkeys-modal");
const hotkeysCloseBtn = document.getElementById("hotkeys-close-btn");

const SIDEBAR_MIN_W = 236;
const SIDEBAR_MAX_W = 380;
const SIDEBAR_DEFAULT_W = 268;
const SIDEBAR_SNAP_COLLAPSE_W = 152;
const SIDEBAR_SNAP_EXPAND_W = 132;

function applySidebarWidth(width, save = false) {
  const clamped = Math.round(Math.min(SIDEBAR_MAX_W, Math.max(SIDEBAR_MIN_W, Number(width) || SIDEBAR_DEFAULT_W)));
  document.documentElement.style.setProperty("--sidebar-w", `${clamped}px`);
  if (save) window.UserPrefs?.set("sidebarWidth", clamped);
  return clamped;
}

function setSidebarCollapsed(collapsed) {
  const clean = Boolean(collapsed);
  document.body.classList.toggle("sidebar-collapsed", clean);
  window.UserPrefs?.set("sidebarCollapsed", clean);
  if (sidebarCollapseBtn) {
    sidebarCollapseBtn.title = clean ? "Развернуть панель (Ctrl+B)" : "Свернуть панель (Ctrl+B)";
  }
}

function setSidebarSide(side, save = true) {
  const clean = side === "right" ? "right" : "left";
  document.body.classList.toggle("sidebar-right", clean === "right");
  if (save) window.UserPrefs?.set("sidebarSide", clean);

  if (sidebarSideBtn) {
    sidebarSideBtn.title = clean === "right"
      ? "Перенести панель налево (Ctrl+Shift+B)"
      : "Перенести панель направо (Ctrl+Shift+B)";
  }
  if (popoverSidebarSideLabel) {
    popoverSidebarSideLabel.textContent = clean === "right" ? "Панель слева" : "Панель справа";
  }
  sidebarSideOptBtns.forEach((btn) => {
    const active = btn.dataset.sidebarSide === clean;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });
}

function toggleSidebarSide() {
  const next = document.body.classList.contains("sidebar-right") ? "left" : "right";
  setSidebarSide(next, true);
}

// Инициализация состояния боковой панели из UserPrefs
applySidebarWidth(window.UserPrefs?.get("sidebarWidth") ?? SIDEBAR_DEFAULT_W, false);
setSidebarCollapsed(Boolean(window.UserPrefs?.get("sidebarCollapsed")));
setSidebarSide(window.UserPrefs?.get("sidebarSide") || "left", false);

sidebarCollapseBtn?.addEventListener("click", () => {
  setSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"));
});

sidebarSideBtn?.addEventListener("click", () => {
  toggleSidebarSide();
});

popoverSidebarSideBtn?.addEventListener("click", () => {
  closeProfilePopover();
  toggleSidebarSide();
});

sidebarSideOptBtns.forEach((btn) => {
  btn.addEventListener("click", () => setSidebarSide(btn.dataset.sidebarSide, true));
});

// Настройка видимых быстрых кнопок на карточке (Общие настройки -> Внешний вид)
const cardActionsToggleBtns = document.querySelectorAll(".card-act-toggle");
function syncCardActionsSettingsUI() {
  const cfg = window.UserPrefs?.get("cardActions") || { tag: false, note: true, due: false, priority: false };
  cardActionsToggleBtns.forEach((btn) => {
    const key = btn.dataset.cardAct;
    const on = Boolean(cfg[key]);
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  });
}
cardActionsToggleBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.cardAct;
    if (!key) return;
    const cur = window.UserPrefs?.get("cardActions") || { tag: false, note: true, due: false, priority: false };
    const next = { ...cur, [key]: !cur[key] };
    window.UserPrefs?.set("cardActionsCustomized", true);
    window.UserPrefs?.set("cardActions", next);
    syncCardActionsSettingsUI();
    render();
  });
});
syncCardActionsSettingsUI();

// Настройка режима просрочки сроков (По времени / Мягко / По дате)
const overdueModeBtns = document.querySelectorAll(".overdue-mode-btn");
function normalizeOverdueMode(val) {
  return (val === "time" || val === "soft" || val === "date") ? val : "soft";
}
function syncOverdueModeUI() {
  const cur = normalizeOverdueMode(window.UserPrefs?.get("overdueMode"));
  overdueModeBtns.forEach((btn) => {
    const active = btn.dataset.overdueMode === cur;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}
overdueModeBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = normalizeOverdueMode(btn.dataset.overdueMode);
    window.UserPrefs?.set("overdueMode", next);
    syncOverdueModeUI();
    render();
  });
});
syncOverdueModeUI();

// Настройка расположения закреплённых задач (Полка / Сверху / Внутри дня)
const pinPlacementBtns = document.querySelectorAll(".pin-placement-btn");
function normalizePinPlacement(val) {
  return (val === "top" || val === "per-day" || val === "shelf") ? val : "shelf";
}
function syncPinPlacementUI() {
  const cur = normalizePinPlacement(window.UserPrefs?.get("pinPlacement"));
  pinPlacementBtns.forEach((btn) => {
    const active = btn.dataset.pinPlacement === cur;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}
pinPlacementBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = normalizePinPlacement(btn.dataset.pinPlacement);
    window.UserPrefs?.set("pinPlacement", next);
    syncPinPlacementUI();
    render();
  });
});
syncPinPlacementUI();

// Живое обновление сроков в реальном времени (тик раз в 30 сек + при возврате во вкладку)
let lastLiveDueSignature = "";
function computeLiveDueSignature() {
  const DS = window.DateService;
  if (!DS) return "";
  const tKey = DS.todayKey();
  const mode = DS.getOverdueMode();
  const statePairs = todos
    .filter((t) => !t.done && t.due_date)
    .map((t) => `${t.id}:${DS.getDueInfo(t.due_date, false, t.due_time).state}`)
    .sort()
    .join(",");
  return `${tKey}|${mode}|${statePairs}`;
}
function checkLiveDueStatus() {
  if (appScreen.classList.contains("hidden")) return;
  if (window.TaskUI?.isEditing?.()) return;
  const sig = computeLiveDueSignature();
  if (lastLiveDueSignature && sig !== lastLiveDueSignature) {
    lastLiveDueSignature = sig;
    render();
  } else {
    lastLiveDueSignature = sig;
  }
}
setInterval(checkLiveDueStatus, 30000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkLiveDueStatus();
});

// Ресайз боковой панели мышкой за внутреннюю границу (работает всегда:
// сужение за порог сворачивает панель в Mini-Rail, вытягивание — разворачивает обратно,
// двойной клик сбрасывает ширину на стандартную)
if (sidebarResizeHandle) {
  let resizing = false;
  let didDrag = false;
  let startX = 0;
  let lastExpandedWidth = applySidebarWidth(window.UserPrefs?.get("sidebarWidth") ?? SIDEBAR_DEFAULT_W, false);

  sidebarResizeHandle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !DeviceManager.isDesktop()) return;
    e.preventDefault();
    resizing = true;
    didDrag = false;
    startX = e.clientX;
    lastExpandedWidth = applySidebarWidth(window.UserPrefs?.get("sidebarWidth") ?? SIDEBAR_DEFAULT_W, false);
    document.body.classList.add("is-sidebar-resizing");
    sidebarResizeHandle.setPointerCapture?.(e.pointerId);
  });

  sidebarResizeHandle.addEventListener("pointermove", (e) => {
    if (!resizing) return;
    if (!didDrag && Math.abs(e.clientX - startX) < 3) return;
    didDrag = true;

    const isRight = document.body.classList.contains("sidebar-right");
    const isCollapsed = document.body.classList.contains("sidebar-collapsed");
    const rawWidth = isRight ? (window.innerWidth - e.clientX) : e.clientX;

    if (!isCollapsed) {
      if (rawWidth < SIDEBAR_SNAP_COLLAPSE_W) {
        document.body.classList.add("sidebar-collapsed");
        if (sidebarCollapseBtn) sidebarCollapseBtn.title = "Развернуть панель (Ctrl+B)";
      } else {
        lastExpandedWidth = applySidebarWidth(rawWidth, false);
      }
    } else if (rawWidth > SIDEBAR_SNAP_EXPAND_W) {
      document.body.classList.remove("sidebar-collapsed");
      if (sidebarCollapseBtn) sidebarCollapseBtn.title = "Свернуть панель (Ctrl+B)";
      lastExpandedWidth = applySidebarWidth(rawWidth, false);
    }
  });

  const stopResize = (e) => {
    if (!resizing) return;
    resizing = false;
    document.body.classList.remove("is-sidebar-resizing");
    if (e && sidebarResizeHandle.hasPointerCapture?.(e.pointerId)) {
      sidebarResizeHandle.releasePointerCapture(e.pointerId);
    }
    if (didDrag) {
      const collapsedNow = document.body.classList.contains("sidebar-collapsed");
      setSidebarCollapsed(collapsedNow);
      if (!collapsedNow) {
        applySidebarWidth(lastExpandedWidth, true);
      }
    }
  };

  sidebarResizeHandle.addEventListener("pointerup", stopResize);
  sidebarResizeHandle.addEventListener("pointercancel", stopResize);
  sidebarResizeHandle.addEventListener("dblclick", (e) => {
    e.preventDefault();
    setSidebarCollapsed(false);
    lastExpandedWidth = applySidebarWidth(SIDEBAR_DEFAULT_W, true);
  });
}

function goHome() {
  recentlyCompletedIds.clear();
  closeProfilePopover();
  closeSortPopover();
  window.TagUI?.closePopover();
  window.DatePickerUI?.closePopover();
  window.PriorityUI?.closePopover();
  window.BoardUI?.closeJumpPopover();

  const homeTab = window.UserPrefs?.get("homeTab") || "active";
  filterState.status = homeTab;
  window.FilterEngine.clearTagFilters(filterState);
  if ((filterState.search || "").trim()) {
    setSearchQuery("", "reset");
  }
  syncComposerInheritedTags(true);
  syncComposerInheritedDue(true);
  visibleCount = 25;

  if (activePage !== "tasks") {
    showPage("tasks", { skipHistory: true });
  } else {
    updateFilterUI();
  }
  render();
  window.HistoryManager?.sync();
}

sidebarHomeBtn?.addEventListener("click", goHome);
mobileHomeBtn?.addEventListener("click", goHome);
mobileHomeBtn?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    goHome();
  }
});

// Модалка горячих клавиш
function openHotkeysModal(fromHistory = false) {
  closeProfilePopover();
  closeSortPopover();
  window.HotkeyManager?.renderCheatsheet?.();
  hotkeysModal?.classList.remove("hidden");
  if (fromHistory !== true) {
    window.HistoryManager?.push();
  }
}

function closeHotkeysModal(fromHistory = false) {
  const wasOpen = Boolean(hotkeysModal && !hotkeysModal.classList.contains("hidden"));
  hotkeysModal?.classList.add("hidden");
  if (wasOpen && fromHistory !== true) {
    window.HistoryManager?.notifyModalClosed();
  }
}

popoverHotkeysBtn?.addEventListener("click", () => openHotkeysModal(false));
settingsHotkeysBtn?.addEventListener("click", () => openHotkeysModal(false));
hotkeysCloseBtn?.addEventListener("click", () => closeHotkeysModal(false));
hotkeysModal?.addEventListener("click", (e) => {
  if (e.target === hotkeysModal) closeHotkeysModal(false);
});

function closeProfilePopover() {
  profilePopover?.classList.add("hidden");
  sidebarUserCard?.classList.remove("open");
  resetPopoverLogoutBtn();
}

function toggleProfilePopover(e) {
  e.stopPropagation();
  const willOpen = profilePopover?.classList.contains("hidden");
  if (willOpen) {
    profilePopover.classList.remove("hidden");
    sidebarUserCard?.classList.add("open");
  } else {
    closeProfilePopover();
  }
}

sidebarUserCard?.addEventListener("click", toggleProfilePopover);

document.addEventListener("click", (e) => {
  if (
    profilePopover &&
    !profilePopover.classList.contains("hidden") &&
    !profilePopover.contains(e.target) &&
    !sidebarUserCard?.contains(e.target)
  ) {
    closeProfilePopover();
  }
});

dockSettingsBtn?.addEventListener("click", () => {
  closeProfilePopover();
  showPage(activePage === "settings" ? "tasks" : "settings");
});

popoverChangelogBtn?.addEventListener("click", () => {
  closeProfilePopover();
  UpdateManager.openChangelogModal();
});

function applyTheme(theme) {
  const validTheme = (theme === "dark" || theme === "light" || theme === "system") ? theme : "dark";
  const root = document.documentElement;
  let actualTheme = validTheme;

  if (validTheme === "system") {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    actualTheme = dark ? "dark" : "light";
  }
  root.setAttribute("data-theme", actualTheme);

  themeBtns.forEach(b => b.classList.toggle("active", b.dataset.theme === validTheme));
  localStorage.setItem("theme", validTheme);

  document.querySelectorAll(".icon-sun").forEach(el => {
    el.classList.toggle("hidden", actualTheme !== "dark");
  });
  document.querySelectorAll(".icon-moon").forEach(el => {
    el.classList.toggle("hidden", actualTheme === "dark");
  });

  if (popoverThemeLabel) {
    popoverThemeLabel.textContent = actualTheme === "dark" ? "Светлая тема" : "Тёмная тема";
  }
}

const savedTheme = localStorage.getItem("theme") || "dark";
applyTheme(savedTheme);

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (localStorage.getItem("theme") === "system") applyTheme("system");
});

themeBtns.forEach(btn => btn.addEventListener("click", () => applyTheme(btn.dataset.theme)));

document.querySelectorAll(".theme-toggle-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    applyTheme(isDark ? "light" : "dark");
  });
});

function showPage(page, { skipHistory = false } = {}) {
  activePage = page;
  document.body.classList.toggle("page-tasks-active", page === "tasks");
  pageTasks.classList.toggle("hidden", page !== "tasks");
  pageSettings.classList.toggle("hidden", page !== "settings");
  navBtns.forEach(b => b.classList.toggle("active", b.dataset.page === page));
  dockSettingsBtn?.classList.toggle("active", page === "settings");
  if (dockSettingsBtn) {
    dockSettingsBtn.title = page === "settings" ? "Вернуться к задачам" : "Настройки";
  }
  updateFilterUI();
  syncTagViews();
  window.BoardUI?.syncControlsUI(filterState.status);
  if (!skipHistory) {
    window.HistoryManager?.push();
  }
}

navBtns.forEach(btn => btn.addEventListener("click", () => showPage(btn.dataset.page)));
mobileSettingsBtn?.addEventListener("click", () => showPage("settings"));
mobileSettingsBackBtn?.addEventListener("click", () => showPage("tasks"));

// ==========================================
// 5. PWA И УСТАНОВКА ПРИЛОЖЕНИЯ
// ==========================================
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
const isInStandaloneMode = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
const installSectionEl = document.getElementById("install-section");
const uninstallSectionEl = document.getElementById("uninstall-section");
const iosInstallSectionEl = document.getElementById("ios-install-section");
const pwaFallbackSectionEl = document.getElementById("pwa-fallback-section");
const appSectionDivider = document.getElementById("app-section-divider");
const pwaManageModal = document.getElementById("pwa-manage-modal");

let deferredInstallPrompt = null;

function syncPwaRows() {
  const showUninstall = isInStandaloneMode;
  const showIos = !showUninstall && isIOS;
  const showInstall = !showUninstall && !showIos && !!deferredInstallPrompt;
  const showFallback = !showUninstall && !showIos && !showInstall;

  uninstallSectionEl?.classList.toggle("hidden", !showUninstall);
  iosInstallSectionEl?.classList.toggle("hidden", !showIos);
  installSectionEl?.classList.toggle("hidden", !showInstall);
  pwaFallbackSectionEl?.classList.toggle("hidden", !showFallback);
  appSectionDivider?.classList.remove("hidden");
}

syncPwaRows();

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  if (isIOS || isInStandaloneMode) return;
  deferredInstallPrompt = e;
  syncPwaRows();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  syncPwaRows();
});

document.getElementById("install-btn")?.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  syncPwaRows();
});

function openPwaManageModal(fromHistory = false) {
  pwaManageModal?.classList.remove("hidden");
  if (fromHistory !== true) {
    window.HistoryManager?.push();
  }
}

function closePwaManageModal(fromHistory = false) {
  const wasOpen = Boolean(pwaManageModal && !pwaManageModal.classList.contains("hidden"));
  pwaManageModal?.classList.add("hidden");
  if (wasOpen && fromHistory !== true) {
    window.HistoryManager?.notifyModalClosed();
  }
}

document.getElementById("pwa-manage-btn")?.addEventListener("click", () => {
  openPwaManageModal(false);
});

document.getElementById("pwa-manage-close-btn")?.addEventListener("click", () => {
  closePwaManageModal(false);
});

pwaManageModal?.addEventListener("click", (e) => {
  if (e.target === pwaManageModal) closePwaManageModal(false);
});

document.getElementById("uninstall-btn").addEventListener("click", () => {
  const isAuthed = !!currentUser;
  document.getElementById("modal-text").textContent = isAuthed
    ? "После удаления приложения потребуется войти в аккаунт заново. Все задачи сохранятся в облаке."
    : "Вы в локальном режиме — убедитесь, что важные задачи сохранены.";

  if (isIOS) {
    document.getElementById("uninstall-step1").textContent = "Зажми иконку приложения на экране Домой";
    document.getElementById("uninstall-step2").innerHTML = "Нажми <strong>«Удалить приложение»</strong>";
    document.getElementById("uninstall-step3").innerHTML = "Подтверди нажав <strong>«Удалить»</strong>";
  } else {
    document.getElementById("uninstall-step1").textContent = "Нажми правой кнопкой на иконку в панели задач или на рабочем столе";
    document.getElementById("uninstall-step2").innerHTML = "Выбери <strong>«Удалить To-Do List»</strong>";
    document.getElementById("uninstall-step3").innerHTML = "Подтверди удаление в появившемся окне";
  }
  document.getElementById("uninstall-modal").classList.remove("hidden");
});

document.getElementById("modal-close-btn").addEventListener("click", () => {
  document.getElementById("uninstall-modal").classList.add("hidden");
});

// ==========================================
// 6. АВТОРИЗАЦИЯ И ГОСТЕВОЙ РЕЖИМ (FIREBASE)
// ==========================================
const guestWarningModal = document.getElementById("guest-warning-modal");
const guestContinueBtn = document.getElementById("guest-continue-btn");
const guestCancelBtn = document.getElementById("guest-cancel-btn");

function unsubscribeRealtime() {
  if (unsubTodos) { unsubTodos(); unsubTodos = null; }
  if (unsubTags) { unsubTags(); unsubTags = null; }
}

async function syncGuestDataToCloud(userId) {
  if (!hasCloud || !userId) return;
  const localTags = DataStore.getLocalTags();
  const localTodos = DataStore.getLocalTodos();
  if (!localTags.length && !localTodos.length) return;

  try {
    const batch = window.fbDb.batch();
    const tagIdMap = {};

    localTags.forEach(t => {
      const norm = window.TagService.normalizeTag(t);
      const newRef = userTagsRef(userId).doc();
      tagIdMap[t.id] = newRef.id;
      batch.set(newRef, {
        name: norm.name,
        color: norm.color,
        icon: norm.icon,
        created_at: norm.created_at
      });
    });

    localTodos.forEach(t => {
      const newRef = userTodosRef(userId).doc();
      const mappedIds = window.TagService.getTodoTagIds(t)
        .map(oldId => tagIdMap[oldId])
        .filter(Boolean);
      batch.set(newRef, {
        text: t.text,
        done: !!t.done,
        created_at: t.created_at || new Date().toISOString(),
        updated_at: t.updated_at || null,
        done_at: t.done_at || null,
        tag_ids: mappedIds,
        tag_id: mappedIds[0] || null,
        notes: typeof t.notes === "string" ? t.notes : "",
        pinned: !!t.pinned,
        priority: t.priority ?? null,
        order: typeof t.order === "number" ? t.order : null,
        due_date: t.due_date || null
      });
    });

    await batch.commit();
    localStorage.removeItem("guest_todos");
    localStorage.removeItem("guest_tags");
  } catch (error) {
    console.error("Ошибка переноса гостевых данных:", error);
  }
}

function updateUserUI(user) {
  document.getElementById("account-ui-authorized")?.classList.toggle("hidden", isGuest);
  document.getElementById("account-ui-guest")?.classList.toggle("hidden", !isGuest);

  if (!isGuest && user) {
    const email = user.email || user.displayName || "Пользователь";
    const initial = email.charAt(0).toUpperCase();
    document.getElementById("account-avatar").textContent = initial;
    document.getElementById("settings-user-email").textContent = email;

    if (sidebarAvatar) sidebarAvatar.textContent = initial;
    if (sidebarUserEmail) sidebarUserEmail.textContent = email;
    if (popoverAccountEmail) popoverAccountEmail.textContent = email;
    if (sidebarUserStatus) {
      sidebarUserStatus.textContent = "Firebase • онлайн";
      sidebarUserStatus.classList.remove("is-guest");
    }
    if (popoverAccountSub) {
      popoverAccountSub.textContent = "Firebase • синхронизация";
      popoverAccountSub.classList.remove("is-guest");
    }
    sidebarStatusDot?.classList.remove("is-guest");
    if (popoverAuthBtn && popoverAuthLabel) {
      popoverAuthBtn.classList.add("danger");
      popoverAuthLabel.textContent = "Выйти из аккаунта";
    }

    if (settingsPasswordDesc) {
      const hasPasswordProvider = (user.providerData || []).some(p => p.providerId === "password");
      settingsPasswordDesc.textContent = hasPasswordProvider
        ? "Отправить ссылку для смены пароля на вашу почту"
        : "Вход через Google — ссылка позволит задать отдельный пароль для входа по почте";
    }
    resetSettingsPasswordUI();
  } else {
    if (sidebarAvatar) sidebarAvatar.textContent = "Г";
    if (sidebarUserEmail) sidebarUserEmail.textContent = "Гость";
    if (popoverAccountEmail) popoverAccountEmail.textContent = "Гость";
    if (sidebarUserStatus) {
      sidebarUserStatus.textContent = "Локальный режим";
      sidebarUserStatus.classList.add("is-guest");
    }
    if (popoverAccountSub) {
      popoverAccountSub.textContent = "Локальный режим";
      popoverAccountSub.classList.add("is-guest");
    }
    sidebarStatusDot?.classList.add("is-guest");
    if (popoverAuthBtn && popoverAuthLabel) {
      popoverAuthBtn.classList.remove("danger");
      popoverAuthLabel.textContent = "Войти в аккаунт";
    }
  }
}

async function showApp(user) {
  unsubscribeRealtime();
  currentUser = isGuest ? null : user;
  updateUserUI(user);

  if (!isGuest && user) {
    await syncGuestDataToCloud(user.uid);
  }

  authScreen.classList.add("hidden");
  appScreen.classList.remove("hidden");
  showPage("tasks", { skipHistory: true });
  window.HistoryManager?.start();

  if (!isGuest && hasCloud && user) {
    subscribeRealtime(user.uid);
  } else {
    await loadTags();
    await loadTodos();
  }
}

function showAuth() {
  closeProfilePopover();
  unsubscribeRealtime();
  isGuest = false;
  currentUser = null;
  todos = [];
  tags = [];
  composerTagIds = [];
  composerTagsDirty = false;
  composerDueDate = null;
  composerDueTime = null;
  composerDueDirty = false;
  composerPriority = null;
  filterState = window.FilterEngine.createState();
  if (searchInput) searchInput.value = "";
  if (mobileSearchInput) mobileSearchInput.value = "";
  mobileSearchBar?.classList.add("hidden");
  syncSearchControlsUI();
  recentlyCompletedIds.clear();
  actionUndoStack.length = 0;
  window.HistoryManager?.reset();
  window.TagUI.closePopover();
  window.TagUI.closeModal(true);
  window.TaskModalUI?.close(true);
  window.DatePickerUI?.closePopover();
  window.PriorityUI?.closePopover();
  window.TaskUI.resetState();
  window.BoardUI?.resetState();
  window.CalendarUI?.resetState();
  window.TagUI.renderComposerButton();
  window.DatePickerUI?.renderComposerDueButton();
  window.PriorityUI?.renderComposerButton();

  activeTab = "login";
  localStorage.removeItem("guest_mode_active");
  authTabs.forEach(t => {
    const isActive = t.dataset.tab === "login";
    t.classList.toggle("active", isActive);
    t.setAttribute("aria-selected", String(isActive));
  });
  const authSubtitleNode = document.getElementById("auth-subtitle");
  if (authSubtitleNode) authSubtitleNode.textContent = "Добро пожаловать в To-Do List";
  authPassword?.setAttribute("autocomplete", "current-password");
  authSubmit.textContent = "Войти";
  authError.textContent = "";
  forgotPasswordBtn?.classList.remove("hidden", "highlight");
  resetSettingsPasswordUI();
  authEmail.value = savedLoginEmail || "";
  authPassword.value = "";

  appScreen.classList.add("hidden");
  authScreen.classList.remove("hidden");
}

function enterGuestMode() {
  isGuest = true;
  currentUser = null;
  localStorage.setItem("guest_mode_active", "true");
  showApp({ email: "Гость" });
}

const authSubtitleEl = document.getElementById("auth-subtitle");
const authGuestBtn = document.getElementById("auth-guest-btn");

authGuestBtn?.addEventListener("click", () => {
  guestWarningModal?.classList.remove("hidden");
});

authTabs.forEach(tab => {
  tab.addEventListener("click", () => {
    const targetTab = tab.dataset.tab;
    if (targetTab === "guest") {
      guestWarningModal?.classList.remove("hidden");
      return;
    }

    const prevTab = activeTab;
    activeTab = targetTab;

    if (activeTab === "register") {
      savedLoginEmail = authEmail.value;
      authEmail.value = "";
      authPassword.value = "";
    } else if (activeTab === "login" && prevTab === "register") {
      authEmail.value = savedLoginEmail;
      authPassword.value = "";
    }

    authTabs.forEach(t => {
      const isActive = t.dataset.tab === activeTab;
      t.classList.toggle("active", isActive);
      t.setAttribute("aria-selected", String(isActive));
    });
    if (authSubtitleEl) {
      authSubtitleEl.textContent = activeTab === "login"
        ? "Добро пожаловать в To-Do List"
        : "Создайте аккаунт для синхронизации";
    }
    authPassword?.setAttribute("autocomplete", activeTab === "login" ? "current-password" : "new-password");
    authSubmit.textContent = activeTab === "login" ? "Войти" : "Создать аккаунт";
    authError.textContent = "";
    forgotPasswordBtn?.classList.toggle("hidden", activeTab !== "login");
    forgotPasswordBtn?.classList.remove("highlight");
    authEmail?.classList.remove("error");
    authPassword?.classList.remove("error");
  });
});

guestContinueBtn?.addEventListener("click", () => {
  guestWarningModal.classList.add("hidden");
  enterGuestMode();
});

guestCancelBtn?.addEventListener("click", () => {
  guestWarningModal.classList.add("hidden");
});

document.getElementById("guest-login-btn")?.addEventListener("click", showAuth);

authSubmit.addEventListener("click", async () => {
  if (!hasCloud) {
    authError.textContent = "Облачная база не подключена. Используйте режим «Без авторизации».";
    return;
  }

  const email = authEmail.value.trim();
  const password = authPassword.value;
  authError.textContent = "";

  if (!email || !password) {
    authError.textContent = "Заполните email и пароль";
    return;
  }

  authSubmit.disabled = true;
  authSubmit.textContent = "Подождите…";

  try {
    if (activeTab === "login") {
      await window.fbAuth.signInWithEmailAndPassword(email, password);
    } else {
      await window.fbAuth.createUserWithEmailAndPassword(email, password);
    }
  } catch (error) {
    authError.style.color = "var(--accent2)";
    authError.textContent = translateAuthError(error);
    if (
      activeTab === "login" &&
      (error?.code === "auth/invalid-credential" || error?.code === "auth/wrong-password")
    ) {
      forgotPasswordBtn?.classList.add("highlight");
    }
  } finally {
    authSubmit.disabled = false;
    authSubmit.textContent = activeTab === "login" ? "Войти" : "Зарегистрироваться";
  }
});

authGoogle.addEventListener("click", async () => {
  if (!hasCloud) {
    authError.style.color = "var(--accent2)";
    authError.textContent = "Firebase не загрузился. Проверьте подключение или отключите блокировщик.";
    return;
  }
  authError.textContent = "";
  const provider = new firebase.auth.GoogleAuthProvider();
  try {
    await window.fbAuth.signInWithPopup(provider);
  } catch (error) {
    if (error.code === "auth/popup-blocked" || error.code === "auth/operation-not-supported-in-this-environment") {
      await window.fbAuth.signInWithRedirect(provider);
      return;
    }
    const msg = translateAuthError(error);
    if (msg) {
      authError.style.color = "var(--accent2)";
      authError.textContent = msg;
    }
  }
});

async function performLogout() {
  unsubscribeRealtime();
  if (hasCloud) await window.fbAuth.signOut();
  resetLogoutBtn();
  resetPopoverLogoutBtn();
  showAuth();
}

// Безопасный выход (двойной клик) в Настройках
let logoutTimer;
function resetLogoutBtn() {
  if (!settingsLogoutBtn) return;
  settingsLogoutBtn.classList.remove("confirm-mode");
  settingsLogoutBtn.innerHTML = `
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      <path d="M6 2H3a1 1 0 00-1 1v10a1 1 0 001 1h3M11 11l3-3-3-3M14 8H6"/>
    </svg>
    <span>Выйти</span>
  `;
}

settingsLogoutBtn?.addEventListener("click", async () => {
  if (settingsLogoutBtn.classList.contains("confirm-mode")) {
    clearTimeout(logoutTimer);
    await performLogout();
  } else {
    settingsLogoutBtn.classList.add("confirm-mode");
    settingsLogoutBtn.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 2v8M8 14h.01"/>
      </svg>
      <span>Подтвердить</span>
    `;
    logoutTimer = setTimeout(resetLogoutBtn, 3000);
  }
});

// Безопасный выход (двойной клик) во всплывающем меню профиля на ПК
let popoverLogoutTimer;
function resetPopoverLogoutBtn() {
  if (!popoverAuthBtn || !popoverAuthLabel) return;
  popoverAuthBtn.classList.remove("confirm-mode");
  popoverAuthLabel.textContent = isGuest ? "Войти в аккаунт" : "Выйти из аккаунта";
}

popoverAuthBtn?.addEventListener("click", async () => {
  if (isGuest) {
    closeProfilePopover();
    showAuth();
    return;
  }
  if (popoverAuthBtn.classList.contains("confirm-mode")) {
    clearTimeout(popoverLogoutTimer);
    await performLogout();
  } else {
    popoverAuthBtn.classList.add("confirm-mode");
    popoverAuthLabel.textContent = "Нажмите ещё раз для выхода";
    popoverLogoutTimer = setTimeout(resetPopoverLogoutBtn, 3000);
  }
});

if (hasCloud) {
  window.fbAuth.getRedirectResult().catch((error) => {
    const msg = translateAuthError(error);
    if (msg) {
      authError.style.color = "var(--accent2)";
      authError.textContent = msg;
    }
  });

  window.fbAuth.onAuthStateChanged((user) => {
    loadingScreen.classList.add("fade-out");
    if (user) {
      isGuest = false;
      localStorage.removeItem("guest_mode_active");
      showApp(user);
    } else if (localStorage.getItem("guest_mode_active") === "true") {
      enterGuestMode();
    } else {
      showAuth();
    }
  });
} else {
  loadingScreen.classList.add("fade-out");
  enterGuestMode();
}


// Сброс пароля (на экране входа и в настройках)
let settingsResetCooldownTimer = null;

function resetSettingsPasswordUI() {
  if (settingsResetCooldownTimer) {
    clearInterval(settingsResetCooldownTimer);
    settingsResetCooldownTimer = null;
  }
  if (settingsResetPasswordBtn) {
    settingsResetPasswordBtn.disabled = false;
    settingsResetPasswordBtn.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>
      </svg>
      <span>Сбросить пароль</span>
    `;
  }
  if (settingsPasswordStatus) {
    settingsPasswordStatus.textContent = "";
    settingsPasswordStatus.className = "settings-status-msg hidden";
  }
}

function showResetModalStatus(message, type) {
  if (!resetPasswordStatus) return;
  resetPasswordStatus.textContent = message;
  resetPasswordStatus.className = `reset-status-msg ${type}`;
}

function showSettingsPasswordStatus(message, type) {
  if (!settingsPasswordStatus) return;
  settingsPasswordStatus.textContent = message;
  settingsPasswordStatus.className = `settings-status-msg ${type}`;
}

function openResetPasswordModal() {
  if (!resetPasswordModal) return;
  if (resetEmailInput) {
    resetEmailInput.value = authEmail?.value.trim() || "";
  }
  if (resetPasswordStatus) {
    resetPasswordStatus.textContent = "";
    resetPasswordStatus.className = "reset-status-msg hidden";
  }
  if (resetSendBtn) {
    resetSendBtn.disabled = false;
    resetSendBtn.textContent = "Отправить ссылку";
  }
  resetPasswordModal.classList.remove("hidden");
  setTimeout(() => resetEmailInput?.focus(), 50);
}

function closeResetPasswordModal() {
  resetPasswordModal?.classList.add("hidden");
}

forgotPasswordBtn?.addEventListener("click", openResetPasswordModal);
resetCancelBtn?.addEventListener("click", closeResetPasswordModal);

resetPasswordModal?.addEventListener("click", (e) => {
  if (e.target === resetPasswordModal) closeResetPasswordModal();
});

resetEmailInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    resetSendBtn?.click();
  }
});

resetSendBtn?.addEventListener("click", async () => {
  if (!hasCloud) {
    showResetModalStatus("Облачная база не подключена. Проверьте соединение.", "error");
    return;
  }

  const email = resetEmailInput?.value.trim() || "";
  if (!email) {
    showResetModalStatus("Введите email вашего аккаунта.", "error");
    resetEmailInput?.focus();
    return;
  }

  resetSendBtn.disabled = true;
  resetSendBtn.textContent = "Отправляем…";

  try {
    await window.fbAuth.sendPasswordResetEmail(email);
    showResetModalStatus(
      `Письмо отправлено на ${email}. Проверьте «Входящие» и папку «Спам». Если вы всегда входили только через Google, можно использовать кнопку «Войти через Google».`,
      "success"
    );
    resetSendBtn.textContent = "Отправить ещё раз";
  } catch (error) {
    showResetModalStatus(translateAuthError(error, true), "error");
    resetSendBtn.textContent = "Отправить ссылку";
  } finally {
    resetSendBtn.disabled = false;
  }
});

settingsResetPasswordBtn?.addEventListener("click", async () => {
  if (!hasCloud || !currentUser?.email) {
    showSettingsPasswordStatus("Не удалось определить email текущего аккаунта.", "error");
    return;
  }

  const email = currentUser.email;
  settingsResetPasswordBtn.disabled = true;
  settingsResetPasswordBtn.querySelector("span").textContent = "Отправляем…";

  try {
    await window.fbAuth.sendPasswordResetEmail(email);
    showSettingsPasswordStatus(
      `Ссылка для сброса пароля отправлена на ${email}. Проверьте «Входящие» и папку «Спам».`,
      "success"
    );

    let secondsLeft = 60;
    settingsResetPasswordBtn.querySelector("span").textContent = `Повторить (${secondsLeft}с)`;
    settingsResetCooldownTimer = setInterval(() => {
      secondsLeft--;
      if (secondsLeft <= 0) {
        clearInterval(settingsResetCooldownTimer);
        settingsResetCooldownTimer = null;
        settingsResetPasswordBtn.disabled = false;
        settingsResetPasswordBtn.querySelector("span").textContent = "Сбросить пароль";
      } else {
        settingsResetPasswordBtn.querySelector("span").textContent = `Повторить (${secondsLeft}с)`;
      }
    }, 1000);
  } catch (error) {
    showSettingsPasswordStatus(translateAuthError(error, true), "error");
    settingsResetPasswordBtn.disabled = false;
    settingsResetPasswordBtn.querySelector("span").textContent = "Сбросить пароль";
  }
});

function translateAuthError(error, isReset = false) {
  const code = error?.code || "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "";
  if (isReset && code === "auth/user-not-found") {
    return "Аккаунт с таким email не найден";
  }
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Неверный email или пароль";
  }
  if (code === "auth/email-already-in-use") return "Пользователь с таким email уже существует";
  if (code === "auth/weak-password") return "Пароль должен быть не менее 6 символов";
  if (code === "auth/invalid-email") return "Введите корректный email";
  if (code === "auth/too-many-requests") return "Слишком много попыток. Попробуйте позже";
  if (code === "auth/network-request-failed") return "Нет подключения к интернету";
  if (code === "auth/unauthorized-domain") return "Домен не разрешён в Firebase (Authorized domains)";
  return error?.message || "Ошибка авторизации";
}

const eyeBtn = document.getElementById("eye-btn");
eyeBtn.addEventListener("click", () => {
  const isPassword = authPassword.type === "password";
  authPassword.type = isPassword ? "text" : "password";
  eyeBtn.querySelector(".eye-open").classList.toggle("hidden", isPassword);
  eyeBtn.querySelector(".eye-closed").classList.toggle("hidden", !isPassword);
});

// ==========================================
// 7. РАБОТА С ЗАДАЧАМИ И REALTIME-СИНХРОНИЗАЦИЯ
// ==========================================
function syncTagViews(stats = null) {
  const excluded = window.TaskUI.getPendingDeleteIds();
  const s = stats || window.FilterEngine.getStats(todos, tags, excluded);
  window.TagUI.renderFilters(s);
  window.TagUI.renderSettingsList(s);
  window.TagUI.renderComposerButton();
  window.TagUI.refreshPopover();
}

function subscribeRealtime(userId) {
  unsubscribeRealtime();

  unsubTags = userTagsRef(userId)
    .orderBy("created_at", "asc")
    .onSnapshot(
      (snap) => {
        tags = snap.docs.map(doc => window.TagService.normalizeTag({ id: doc.id, ...doc.data() }));
        const validSet = new Set(tags.map(t => t.id));
        window.FilterEngine.pruneDeletedTags(filterState, validSet);
        composerTagIds = composerTagIds.filter(id => validSet.has(id));
        render();
      },
      (err) => console.error("Realtime tags error:", err)
    );

  unsubTodos = userTodosRef(userId)
    .orderBy("created_at", "desc")
    .onSnapshot(
      (snap) => {
        todos = snap.docs.map(doc => window.TaskService.normalizeTodo({ id: doc.id, ...doc.data() }));
        render();
      },
      (err) => console.error("Realtime todos error:", err)
    );
}

async function loadTags() {
  tags = await DataStore.fetchTags(isGuest, currentUser?.uid);
  const validSet = new Set(tags.map(t => t.id));
  window.FilterEngine.pruneDeletedTags(filterState, validSet);
  composerTagIds = composerTagIds.filter(id => validSet.has(id));
}

async function loadTodos() {
  todos = await DataStore.fetchTodos(isGuest, currentUser?.uid);
  render();
}

function syncComposerInheritedTags(force = false) {
  if (!force && composerTagsDirty) return;
  if (filterState.tagIds.length > 0 && !filterState.untaggedOnly) {
    composerTagIds = filterState.tagIds.slice(0, window.TagService.MAX_TAGS_PER_TODO);
  } else {
    composerTagIds = [];
  }
  composerTagsDirty = false;
  window.TagUI.renderComposerButton();
}

function syncComposerInheritedDue(force = false) {
  if (!force && composerDueDirty) return;
  composerDueDate = filterState.status === "today" ? window.DateService.todayKey() : null;
  composerDueTime = null;
  composerDueDirty = false;
  window.DatePickerUI?.renderComposerDueButton();
}

function syncSearchControlsUI() {
  const hasQuery = Boolean((filterState.search || "").trim());
  searchClearBtn?.classList.toggle("hidden", !hasQuery);
  searchKbdHint?.classList.toggle("hidden", hasQuery);
  mobileSearchClearBtn?.classList.toggle("hidden", !hasQuery);
  mobileSearchToggle?.classList.toggle("is-active", hasQuery || !mobileSearchBar?.classList.contains("hidden"));
}

function setSearchQuery(value, source = "desktop") {
  filterState.search = value;
  if (source !== "desktop" && searchInput && searchInput.value !== value) {
    searchInput.value = value;
  }
  if (source !== "mobile" && mobileSearchInput && mobileSearchInput.value !== value) {
    mobileSearchInput.value = value;
  }
  visibleCount = 25;
  syncSearchControlsUI();
  render();
}

const composerEl = document.getElementById("task-composer");
const composerCancelBtn = document.getElementById("composer-cancel-btn");
const composerIdleHintBtn = document.getElementById("composer-idle-hint");

// Умный плейсхолдер: живые фразы в покое, плавный переход к «Добавить задачу…» при открытии
const ComposerPlaceholder = (() => {
  const HINTS = [
    "Заварить кофе...",
    "Выключить плиту перед уходом...",
    "Прочитать 5 страниц...",
    "Позвонить маме...",
    "Выпить стакан воды...",
    "Сделать зарядку...",
    "Проверить почту...",
    "Купить продукты..."
  ];
  const PROMPT_TEXT = "Добавить задачу…";

  let el = null;
  let hintIdx = 0;
  let charIdx = 0;
  let phase = "typing"; // "typing" | "pause" | "erasing"
  let mode = "idle";    // "idle" | "active"
  let loopTimer = null;
  let transitionTimer = null;

  function clearTimers() {
    if (loopTimer) {
      clearTimeout(loopTimer);
      loopTimer = null;
    }
    if (transitionTimer) {
      clearTimeout(transitionTimer);
      transitionTimer = null;
    }
  }

  function stepTypewriter() {
    if (!el || mode !== "idle") return;
    if (input && input.value.length > 0) {
      el.classList.add("is-hidden");
      return;
    }

    el.classList.remove("is-hidden", "is-prompt", "is-fading");
    const phrase = HINTS[hintIdx];

    if (phase === "typing") {
      charIdx++;
      el.textContent = phrase.slice(0, charIdx);
      if (charIdx >= phrase.length) {
        phase = "pause";
        loopTimer = setTimeout(stepTypewriter, 1900);
      } else {
        loopTimer = setTimeout(stepTypewriter, 68);
      }
      return;
    }

    if (phase === "pause") {
      phase = "erasing";
      loopTimer = setTimeout(stepTypewriter, 45);
      return;
    }

    if (phase === "erasing") {
      charIdx--;
      el.textContent = phrase.slice(0, Math.max(0, charIdx));
      if (charIdx <= 0) {
        hintIdx = (hintIdx + 1) % HINTS.length;
        phase = "typing";
        loopTimer = setTimeout(stepTypewriter, 420);
      } else {
        loopTimer = setTimeout(stepTypewriter, 42);
      }
    }
  }

  function onOpen() {
    if (!el) return;
    clearTimers();
    mode = "active";

    if (input && input.value.length > 0) {
      el.classList.add("is-hidden");
      el.classList.remove("is-fading");
      return;
    }

    // Плавно уводим текущую подсказку и проявляем полупрозрачное «Добавить задачу…»
    el.classList.remove("is-hidden");
    el.classList.add("is-fading");

    transitionTimer = setTimeout(() => {
      if (mode !== "active") return;
      if (input && input.value.length > 0) {
        el.classList.add("is-hidden");
        el.classList.remove("is-fading");
        return;
      }
      el.textContent = PROMPT_TEXT;
      el.classList.add("is-prompt");
      el.classList.remove("is-fading");
    }, 165);
  }

  function onInput() {
    if (!el) return;
    const hasChars = Boolean(input && input.value.length > 0);
    if (hasChars) {
      clearTimers();
      el.classList.add("is-hidden");
      el.classList.remove("is-fading");
    } else if (mode === "active") {
      el.textContent = PROMPT_TEXT;
      el.classList.add("is-prompt");
      el.classList.remove("is-hidden", "is-fading");
    }
  }

  function onIdle(delayMs = 360) {
    if (!el) return;
    clearTimers();
    mode = "idle";

    if (input && input.value.length > 0) {
      el.classList.add("is-hidden");
      return;
    }

    el.classList.add("is-fading");
    transitionTimer = setTimeout(() => {
      if (mode !== "idle") return;
      if (input && input.value.length > 0) {
        el.classList.add("is-hidden");
        return;
      }
      el.textContent = "";
      el.classList.remove("is-prompt", "is-fading", "is-hidden");
      charIdx = 0;
      phase = "typing";
      hintIdx = (hintIdx + 1) % HINTS.length;
      loopTimer = setTimeout(stepTypewriter, Math.max(80, delayMs - 160));
    }, 160);
  }

  function init() {
    el = document.getElementById("composer-placeholder");
    if (!el) return;
    el.textContent = "";
    mode = "idle";
    charIdx = 0;
    phase = "typing";
    loopTimer = setTimeout(stepTypewriter, 350);
  }

  return { init, onOpen, onInput, onIdle };
})();

function autoResizeComposerInput() {
  if (!input) return;
  input.style.height = "auto";
  const maxH = 112;
  input.style.height = Math.min(maxH, Math.max(24, input.scrollHeight)) + "px";
  input.style.overflowY = input.scrollHeight > maxH ? "auto" : "hidden";
}

function expandComposer(focusInput = true) {
  if (!composerEl) return;
  const wasExpanded = composerEl.classList.contains("is-expanded");
  if (!wasExpanded) {
    composerEl.classList.add("is-expanded");
    autoResizeComposerInput();
    ComposerPlaceholder.onOpen();
  }
  if (focusInput && document.activeElement !== input) {
    input?.focus();
  }
}

function collapseComposer(clearText = false, idleDelayMs = 360) {
  if (!composerEl) return;
  window.TagUI.closeHashtagSuggest();
  if (clearText && input) {
    input.value = "";
    composerPriority = null;
    syncComposerInheritedTags(true);
    syncComposerInheritedDue(true);
    window.PriorityUI?.renderComposerButton();
    updateComposerSubmitState();
  }
  composerEl.classList.remove("is-expanded");
  if (input) {
    input.style.height = "";
    input.style.overflowY = "hidden";
    if (document.activeElement === input) input.blur();
  }
  ComposerPlaceholder.onIdle(idleDelayMs);
}

function updateComposerSubmitState() {
  if (!addBtn || !input) return;
  const hasValue = input.value.trim().length > 0;
  addBtn.classList.toggle("has-value", hasValue);
  autoResizeComposerInput();
  ComposerPlaceholder.onInput();
}

async function insertTodo(rawText, options = {}) {
  const prioExtracted = window.PriorityService
    ? window.PriorityService.extractFromText(rawText)
    : { cleanText: rawText, priority: null };
  const { cleanText, matchedTagIds } = window.TagService.extractHashtags(prioExtracted.cleanText, tags);

  const isBoardQuickAdd = Boolean(options && options.fromBoard);
  const explicitBoardTags = Array.isArray(options.tagIds) ? options.tagIds : [];
  const inheritedBoardTags = filterState.untaggedOnly ? [] : filterState.tagIds;
  const baseTagIds = isBoardQuickAdd
    ? (explicitBoardTags.length ? explicitBoardTags : inheritedBoardTags)
    : composerTagIds;

  const combinedIds = [];
  for (const id of [...baseTagIds, ...matchedTagIds]) {
    if (!combinedIds.includes(id) && combinedIds.length < window.TagService.MAX_TAGS_PER_TODO) {
      combinedIds.push(id);
    }
  }

  const dueToAttach = isBoardQuickAdd
    ? (options.dueDate || null)
    : (composerDueDate || null);
  const dueTimeToAttach = isBoardQuickAdd
    ? (options.dueTime || null)
    : (dueToAttach ? (composerDueTime || null) : null);
  const priorityToAttach = isBoardQuickAdd
    ? (options.priority ?? prioExtracted.priority ?? null)
    : (composerPriority ?? prioExtracted.priority ?? null);

  if (!isBoardQuickAdd) {
    // После отправки возвращаем автонаследование активного фильтра (тег и срок) и сбрасываем приоритет
    composerPriority = null;
    syncComposerInheritedTags(true);
    syncComposerInheritedDue(true);
    window.PriorityUI?.renderComposerButton();
  }

  const created = await DataStore.createTodo(cleanText, combinedIds, dueToAttach, priorityToAttach, isGuest, currentUser?.uid, dueTimeToAttach);
  if (created?.id) {
    window.TaskUI.markJustCreated(created.id);
    if (isGuest) {
      todos = DataStore.getLocalTodos().map(window.TaskService.normalizeTodo);
      render();
    }
  }
}

function escapeHtml(s) {
  return window.TagService.escapeHtml(s);
}

const iconEmptyCheck = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;
const iconEmptyList = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"></rect><line x1="8" y1="9" x2="16" y2="9"></line><line x1="8" y1="13" x2="14" y2="13"></line></svg>`;

function updateDesktopHeader() {
  if (!desktopViewTitle) return;
  const titles = {
    today: 'На <span>сегодня</span>',
    upcoming: 'Предстоящие <span>задачи</span>',
    active: 'Активные <span>задачи</span>',
    all: 'Все <span>задачи</span>',
    done: 'Выполненные <span>задачи</span>'
  };
  desktopViewTitle.innerHTML = titles[filterState.status] || titles.active;
}


// ==========================================
// СОРТИРОВКА ЗАДАЧ (UserPrefs.sortBy)
// ==========================================
const SORT_OPTIONS = [
  { id: "default", label: "По умолчанию", shortLabel: "Сортировка", hint: "Закреп и приоритет" },
  { id: "priority", label: "По приоритету", shortLabel: "Приоритет", hint: "P1 → P3 → без" },
  { id: "due", label: "По сроку", shortLabel: "По сроку", hint: "Сначала ближайшие" },
  { id: "newest", label: "Сначала новые", shortLabel: "Новые", hint: "По дате создания" },
  { id: "oldest", label: "Сначала старые", shortLabel: "Старые", hint: "По дате создания" },
  { id: "alpha", label: "По алфавиту", shortLabel: "А → Я", hint: "По названию" }
];

const sortTriggerBtn = document.getElementById("sort-trigger-btn");
const sortTriggerLabel = document.getElementById("sort-trigger-label");
const sortPopoverEl = document.getElementById("sort-popover");
let currentSortBy = SORT_OPTIONS.some((o) => o.id === window.UserPrefs?.get("sortBy"))
  ? window.UserPrefs.get("sortBy")
  : "default";

function syncSortTriggerUI() {
  if (!sortTriggerBtn || !sortTriggerLabel) return;
  const opt = SORT_OPTIONS.find((o) => o.id === currentSortBy) || SORT_OPTIONS[0];
  sortTriggerLabel.textContent = opt.shortLabel;
  sortTriggerBtn.classList.toggle("is-custom", currentSortBy !== "default");
  sortTriggerBtn.title = `Сортировка: ${opt.label}`;
}

function isSortPopoverOpen() {
  return Boolean(sortPopoverEl && !sortPopoverEl.classList.contains("hidden"));
}

function closeSortPopover() {
  sortPopoverEl?.classList.add("hidden");
  sortTriggerBtn?.setAttribute("aria-expanded", "false");
}

function renderSortPopover() {
  if (!sortPopoverEl) return;
  const curPin = normalizePinPlacement(window.UserPrefs?.get("pinPlacement"));

  const sortOptionsHtml = SORT_OPTIONS.map((opt) => {
    const active = opt.id === currentSortBy;
    return `
      <button class="sort-option ${active ? "active" : ""}" data-sort-id="${opt.id}" type="button" role="option" aria-selected="${String(active)}">
        <span class="sort-option-text">
          <span class="sort-option-label">${opt.label}</span>
          <span class="sort-option-hint">${opt.hint}</span>
        </span>
        <svg class="sort-option-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      </button>
    `;
  }).join("");

  const pinSectionHtml = `
    <div class="sort-popover-divider" role="separator"></div>
    <div class="sort-pin-section">
      <span class="sort-pin-label">Закреплённые</span>
      <div class="sort-pin-segmented" role="radiogroup" aria-label="Вид закреплённых задач">
        <button class="sort-pin-opt ${curPin === "shelf" ? "active" : ""}" data-sort-pin="shelf" type="button" aria-pressed="${String(curPin === "shelf")}">Полка</button>
        <button class="sort-pin-opt ${curPin === "top" ? "active" : ""}" data-sort-pin="top" type="button" aria-pressed="${String(curPin === "top")}">Сверху</button>
        <button class="sort-pin-opt ${curPin === "per-day" ? "active" : ""}" data-sort-pin="per-day" type="button" aria-pressed="${String(curPin === "per-day")}">В дне</button>
      </div>
    </div>
  `;

  sortPopoverEl.innerHTML = `${sortOptionsHtml}${pinSectionHtml}`;

  sortPopoverEl.querySelectorAll("[data-sort-id]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      currentSortBy = btn.dataset.sortId || "default";
      window.UserPrefs?.set("sortBy", currentSortBy);
      syncSortTriggerUI();
      closeSortPopover();
      render();
    });
  });

  sortPopoverEl.querySelectorAll("[data-sort-pin]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const next = normalizePinPlacement(btn.dataset.sortPin);
      window.UserPrefs?.set("pinPlacement", next);
      syncPinPlacementUI();
      sortPopoverEl.querySelectorAll("[data-sort-pin]").forEach((el) => {
        const isActive = el.dataset.sortPin === next;
        el.classList.toggle("active", isActive);
        el.setAttribute("aria-pressed", String(isActive));
      });
      render();
    });
  });
}

function openSortPopover() {
  if (!sortPopoverEl || !sortTriggerBtn) return;
  closeProfilePopover();
  window.TagUI?.closePopover();
  window.DatePickerUI?.closePopover();
  window.PriorityUI?.closePopover();
  window.BoardUI?.closeJumpPopover();

  renderSortPopover();
  sortPopoverEl.style.visibility = "hidden";
  sortPopoverEl.classList.remove("hidden");

  const rect = sortTriggerBtn.getBoundingClientRect();
  const popW = sortPopoverEl.offsetWidth || 216;
  const popH = sortPopoverEl.offsetHeight || 250;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = rect.right - popW;
  if (left < 10) left = Math.max(10, rect.left);
  if (left + popW > vw - 10) left = Math.max(10, vw - popW - 10);

  let top = rect.bottom + 6;
  if (top + popH > vh - 10) top = Math.max(10, rect.top - popH - 6);

  sortPopoverEl.style.left = `${Math.round(left)}px`;
  sortPopoverEl.style.top = `${Math.round(top)}px`;
  sortPopoverEl.style.visibility = "visible";
  sortTriggerBtn.setAttribute("aria-expanded", "true");
}

sortTriggerBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  if (isSortPopoverOpen()) closeSortPopover();
  else openSortPopover();
});

document.addEventListener("pointerdown", (e) => {
  if (!isSortPopoverOpen()) return;
  if (sortPopoverEl?.contains(e.target) || sortTriggerBtn?.contains(e.target)) return;
  closeSortPopover();
});

window.addEventListener("resize", closeSortPopover);
syncSortTriggerUI();

function applySortOrder(listItems, status, softDoneIds = null) {
  const isEffDone = (t) => Boolean(t.done) && !(softDoneIds && softDoneIds.has(t.id));

  // Чтобы недавно выполненная задача не прыгала вниз, временно сортируем её на исходной позиции
  const sortSource = softDoneIds && softDoneIds.size > 0
    ? listItems.map((t) => (softDoneIds.has(t.id) ? { ...t, done: false } : t))
    : listItems;

  const rawById = new Map(listItems.map((t) => [t.id, t]));
  const baseSorted = window.PriorityService
    ? window.PriorityService.sortTodos(sortSource, status).map((t) => rawById.get(t.id) || t)
    : listItems.slice();

  if (currentSortBy === "default") return baseSorted;

  const getPrioRank = (t) => {
    const n = window.PriorityService ? window.PriorityService.normalize(t?.priority) : null;
    return n === null ? 99 : n;
  };
  const getCreatedMs = (t) => {
    const ts = Date.parse(t?.created_at || "");
    return Number.isNaN(ts) ? 0 : ts;
  };

  return baseSorted.slice().sort((a, b) => {
    const aDone = isEffDone(a);
    const bDone = isEffDone(b);
    if (aDone !== bDone) return aDone ? 1 : -1;
    if (!aDone && Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;

    if (currentSortBy === "priority") {
      const diff = getPrioRank(a) - getPrioRank(b);
      if (diff !== 0) return diff;
      return getCreatedMs(b) - getCreatedMs(a);
    }
    if (currentSortBy === "due") {
      const da = a.due_date || "";
      const db = b.due_date || "";
      if (da !== db) {
        if (!da) return 1;
        if (!db) return -1;
        return da < db ? -1 : 1;
      }
      const ta = a.due_time || "";
      const tb = b.due_time || "";
      if (ta !== tb) {
        if (!ta) return 1;
        if (!tb) return -1;
        return ta < tb ? -1 : 1;
      }
      const pd = getPrioRank(a) - getPrioRank(b);
      return pd !== 0 ? pd : getCreatedMs(b) - getCreatedMs(a);
    }
    if (currentSortBy === "newest") {
      return getCreatedMs(b) - getCreatedMs(a);
    }
    if (currentSortBy === "oldest") {
      return getCreatedMs(a) - getCreatedMs(b);
    }
    if (currentSortBy === "alpha") {
      return String(a.text || "").localeCompare(String(b.text || ""), "ru", { sensitivity: "base" });
    }
    return 0;
  });
}

function render() {
  const excluded = window.TaskUI.getPendingDeleteIds();
  const stats = window.FilterEngine.getStats(todos, tags, excluded);

  // Мягкое выполнение на месте: задачи, закрытые на текущей вкладке, остаются зачёркнутыми
  // на своих позициях до переключения вкладки (в Доске и Месяце работают свои секции)
  const isVisualUpcoming = Boolean(
    window.BoardUI?.isBoardActive(filterState.status) ||
    window.BoardUI?.isMonthActive(filterState.status)
  );
  const useSoftDone = recentlyCompletedIds.size > 0 && filterState.status !== "done" && !isVisualUpcoming;
  const todoById = useSoftDone ? new Map(todos.map((t) => [t.id, t])) : null;
  const filterSource = useSoftDone
    ? todos.map((t) => (recentlyCompletedIds.has(t.id) ? { ...t, done: false } : t))
    : todos;

  const rawFiltered = window.FilterEngine.getVisibleTodos(filterSource, filterState, stats.validIdSet, excluded, tags);
  const rawVisible = useSoftDone ? rawFiltered.map((t) => todoById.get(t.id) || t) : rawFiltered;
  const visible = applySortOrder(rawVisible, filterState.status, useSoftDone ? recentlyCompletedIds : null);

  statTotal.textContent = stats.total;
  statDone.textContent = stats.done;
  statLeft.textContent = stats.left;

  if (sidebarCountToday) {
    const hasLiveOverdue = stats.overdueCount > 0 || todos.some((t) =>
      !t.done && !excluded.has(t.id) && t.due_date && window.DateService?.isOverdue(t.due_date, t.due_time)
    );
    sidebarCountToday.textContent = stats.todayCount;
    sidebarCountToday.classList.toggle("has-overdue", hasLiveOverdue);
  }
  lastLiveDueSignature = computeLiveDueSignature();
  if (sidebarCountUpcoming) sidebarCountUpcoming.textContent = stats.upcomingCount;
  if (sidebarCountAll) sidebarCountAll.textContent = stats.total;
  if (sidebarCountDone) sidebarCountDone.textContent = stats.done;
  if (sidebarCountActive) sidebarCountActive.textContent = stats.left;

  updateDesktopHeader();
  syncTagViews(stats);

  clearBtn.disabled = stats.done === 0;
  footerMsg.textContent = stats.total ? `${stats.done} из ${stats.total} выполнено` : "";

  document.body.classList.toggle("status-upcoming", filterState.status === "upcoming");
  document.body.classList.toggle("status-today", filterState.status === "today");

  const isBoardMode = Boolean(window.BoardUI?.isBoardActive(filterState.status));
  const isMonthMode = Boolean(window.BoardUI?.isMonthActive(filterState.status));
  window.BoardUI?.syncControlsUI(filterState.status);

  if (isBoardMode || isMonthMode) {
    const completedScheduled = window.FilterEngine.getVisibleTodos(
      todos,
      { ...filterState, status: "done" },
      stats.validIdSet,
      excluded,
      tags
    ).filter((t) => Boolean(t.due_date));

    if (isBoardMode) {
      window.CalendarUI?.hideMonth();
      list.classList.add("hidden");
      if (list.children.length > 0) list.innerHTML = "";
      window.BoardUI.renderBoard(visible, stats.validIdSet, completedScheduled);
      window.TaskUI.syncScrollShadow();
      window.TaskModalUI?.refresh?.();
      window.HistoryManager?.sync();
      return;
    }

    window.BoardUI?.hideBoard();
    list.classList.add("hidden");
    if (list.children.length > 0) list.innerHTML = "";
    window.CalendarUI?.renderMonth(visible, stats.validIdSet, completedScheduled);
    window.TaskUI.syncScrollShadow();
    window.TaskModalUI?.refresh?.();
    window.HistoryManager?.sync();
    return;
  }

  window.BoardUI?.hideBoard();
  window.CalendarUI?.hideMonth();
  list.classList.remove("hidden");

  if (visible.length === 0) {
    list.classList.add("is-empty");
    list.innerHTML = "";
    const li = document.createElement("li");
    li.className = "empty";
    let icon = iconEmptyList;
    let title = "Список пуст";
    let sub = "Добавьте первую задачу выше";
    let resetSearchHtml = "";

    if ((filterState.search || "").trim()) {
      title = "Ничего не найдено";
      sub = `По запросу «${escapeHtml(filterState.search.trim())}» совпадений нет`;
      resetSearchHtml = `<button class="empty-reset-btn" id="empty-reset-search-btn" type="button">Сбросить поиск</button>`;
    } else if (filterState.untaggedOnly) {
      icon = iconEmptyCheck;
      title = "Все задачи разобраны";
      sub = "Неразобранных задач без тега не осталось";
    } else if (filterState.tagIds.length > 0) {
      title = filterState.tagIds.length > 1 ? "По этим тегам задач нет" : "По этому тегу задач нет";
      sub = "Выберите другой тег или сбросьте фильтр";
    } else if (filterState.status === "today") {
      icon = iconEmptyCheck;
      title = "На сегодня задач нет";
      sub = "Назначьте срок «Сегодня» любой задаче или создайте новую выше";
    } else if (filterState.status === "upcoming") {
      title = "Нет задач со сроком";
      sub = "Укажите дату через кнопку «Срок» в поле ввода или на карточке";
    } else if (filterState.status === "done") {
      title = "Нет выполненных задач";
      sub = "Завершённые дела появятся здесь";
    } else if (filterState.status === "active" && stats.total > 0) {
      icon = iconEmptyCheck;
      title = "Все задачи выполнены";
      sub = "Можно отдохнуть или запланировать что-то новое";
    }

    li.innerHTML = `
      <div class="empty-icon-wrap">${icon}</div>
      <span>${title}</span>
      <span class="empty-sub">${sub}</span>
      ${resetSearchHtml}
    `;
    li.querySelector("#empty-reset-search-btn")?.addEventListener("click", () => {
      setSearchQuery("", "reset");
    });
    list.appendChild(li);
    window.TaskUI.syncScrollShadow();
    window.TaskModalUI?.refresh?.();
    window.HistoryManager?.sync();
    return;
  }

  const shown = visible.slice(0, visibleCount);
  const remaining = visible.length - shown.length;
  let loadMoreNode = null;

  if (remaining > 0) {
    loadMoreNode = document.createElement("li");
    loadMoreNode.className = "load-more-item";
    const next = Math.min(remaining, 5);
    loadMoreNode.innerHTML = `
      <div class="load-more-row">
        <button class="load-more-btn" type="button">
          Показать ещё ${next}
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M2 5l5 5 5-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        <button class="show-all-btn" type="button">Показать все (${remaining})</button>
      </div>
    `;
    loadMoreNode.querySelector(".load-more-btn").addEventListener("click", () => {
      visibleCount += 5;
      render();
    });
    loadMoreNode.querySelector(".show-all-btn").addEventListener("click", () => {
      visibleCount = visible.length;
      render();
    });
  }

  let groupMode = "created";
  if (filterState.status === "today") {
    groupMode = "today";
  } else if (filterState.status === "upcoming") {
    groupMode = "upcoming";
  } else if (filterState.status === "done") {
    groupMode = "done";
  } else if (currentSortBy === "due") {
    groupMode = "due";
  }

  window.TaskUI.syncList(list, shown, stats.validIdSet, loadMoreNode, {
    groupMode,
    sortBy: currentSortBy,
    softDoneIds: useSoftDone ? recentlyCompletedIds : null
  });

  window.TaskUI.syncScrollShadow();
  window.TaskModalUI?.refresh?.();
  window.HistoryManager?.sync();
}

function pushActionUndo(entry) {
  if (isApplyingUndo || !entry) return;
  actionUndoStack.push(entry);
  if (actionUndoStack.length > 20) actionUndoStack.shift();
}

async function performGlobalUndo() {
  // 1. Если активно отложенное удаление — сначала отменяем его
  if (window.TaskUI?.hasPendingDelete?.()) {
    window.TaskUI.undoDelete();
    return true;
  }

  // 2. Иначе откатываем последнее изменение задачи (выполнение, закреп, срок, приоритет, теги, текст)
  while (actionUndoStack.length > 0) {
    const entry = actionUndoStack.pop();
    const current = todos.find((t) => t.id === entry.todoId);
    if (!current) continue;

    isApplyingUndo = true;
    try {
      if (entry.prev && entry.prev.done === false) {
        recentlyCompletedIds.delete(entry.todoId);
      } else if (entry.prev && entry.prev.done === true && filterState.status !== "done") {
        recentlyCompletedIds.add(entry.todoId);
      }
      await updateTodoFields(entry.todoId, entry.prev);
    } finally {
      isApplyingUndo = false;
    }

    window.TaskUI?.showInfoToast?.(entry.label || "Действие отменено");
    return true;
  }
  return false;
}

async function updateTodoFields(todoId, fields, undoLabel = null) {
  const existing = todos.find((t) => t.id === todoId);
  if (existing && !isApplyingUndo) {
    const prev = {};
    let changed = false;
    Object.keys(fields).forEach((k) => {
      if (k === "updated_at") return;
      const oldVal = existing[k] ?? null;
      const newVal = fields[k] ?? null;
      if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        prev[k] = Array.isArray(oldVal) ? oldVal.slice() : oldVal;
        changed = true;
      }
    });
    if (changed) {
      pushActionUndo({ todoId, prev, label: undoLabel || "Изменение отменено" });
    }
  }
  todos = todos.map(t => t.id === todoId ? { ...t, ...fields } : t);
  render();
  await DataStore.updateTodo(todoId, fields, isGuest, todos, currentUser?.uid);
}

async function updateTodoTags(todoId, nextTagIds) {
  const cleanIds = nextTagIds.slice(0, window.TagService.MAX_TAGS_PER_TODO);
  await updateTodoFields(todoId, { tag_ids: cleanIds, tag_id: cleanIds[0] || null });
}

async function addTodo() {
  const text = input.value.replace(/\r?\n+/g, " ").replace(/\s{2,}/g, " ").trim();
  if (!text) {
    expandComposer(true);
    composerEl?.classList.add("error");
    setTimeout(() => composerEl?.classList.remove("error"), 520);
    return;
  }
  input.value = "";
  window.TagUI.closeHashtagSuggest();
  updateComposerSubmitState();
  if (filterState.status === "done") {
    filterState.status = "active";
    updateFilterUI();
  }
  await insertTodo(text);
  collapseComposer(false, 320);
}

async function toggleDone(todo) {
  const nowDone = !todo.done;
  const doneAt = nowDone ? new Date().toISOString() : null;
  if (nowDone) {
    if (filterState.status !== "done") recentlyCompletedIds.add(todo.id);
  } else {
    recentlyCompletedIds.delete(todo.id);
  }
  await updateTodoFields(
    todo.id,
    { done: nowDone, done_at: doneAt },
    nowDone ? "Выполнение отменено" : "Возврат в активные отменён"
  );
}

async function togglePin(todo) {
  const nextPinned = !todo.pinned;
  await updateTodoFields(
    todo.id,
    { pinned: nextPinned },
    nextPinned ? "Закрепление отменено" : "Открепление отменено"
  );
}

async function commitDeleteTodo(id) {
  todos = todos.filter(t => t.id !== id);
  render();
  await DataStore.removeTodo(id, isGuest, todos, currentUser?.uid);
}

async function clearDone() {
  window.TaskUI.flushPendingDelete();
  const doneIds = todos.filter(t => t.done).map(t => t.id);
  todos = todos.filter(t => !t.done);
  render();
  await DataStore.clearCompletedTodos(doneIds, isGuest, todos, currentUser?.uid);
}

function updateFilterUI() {
  document.body.classList.toggle("status-upcoming", filterState.status === "upcoming");
  document.body.classList.toggle("status-today", filterState.status === "today");
  filterBtns.forEach(b => {
    const isDesktopSidebarBtn = b.classList.contains("sidebar-item");
    const shouldBeActive = b.dataset.filter === filterState.status && (!isDesktopSidebarBtn || activePage === "tasks");
    b.classList.toggle("active", shouldBeActive);
  });
}

filterBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    if (filterState.status !== btn.dataset.filter || activePage !== "tasks") {
      recentlyCompletedIds.clear();
    }
    filterState.status = btn.dataset.filter;
    syncComposerInheritedDue(true);
    visibleCount = 25;
    if (activePage !== "tasks") {
      showPage("tasks", { skipHistory: true });
    } else {
      updateFilterUI();
    }
    render();
    window.HistoryManager?.push();
  });
});

document.getElementById("clear-tag-filter-btn")?.addEventListener("click", () => {
  window.FilterEngine.clearTagFilters(filterState);
  syncComposerInheritedTags(true);
  visibleCount = 25;
  render();
  window.HistoryManager?.push();
});

function isAnyModalOpen() {
  return Boolean(
    !authScreen.classList.contains("hidden") ||
    !resetPasswordModal?.classList.contains("hidden") ||
    !guestWarningModal?.classList.contains("hidden") ||
    !document.getElementById("tag-modal")?.classList.contains("hidden") ||
    !document.getElementById("changelog-modal")?.classList.contains("hidden") ||
    !pwaManageModal?.classList.contains("hidden") ||
    !hotkeysModal?.classList.contains("hidden") ||
    Boolean(window.TaskModalUI?.isOpen?.())
  );
}

function isEditableElement(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

function focusSearchInput() {
  if (activePage !== "tasks") showPage("tasks");
  if (DeviceManager.isDesktop()) {
    searchInput?.focus();
    searchInput?.select();
  } else {
    mobileSearchBar?.classList.remove("hidden");
    syncSearchControlsUI();
    mobileSearchInput?.focus();
  }
}

function navigateToStatusFilter(nextStatus) {
  if (filterState.status !== nextStatus || activePage !== "tasks") {
    recentlyCompletedIds.clear();
  }
  filterState.status = nextStatus;
  syncComposerInheritedDue(true);
  visibleCount = 25;
  if (activePage !== "tasks") {
    showPage("tasks", { skipHistory: true });
  } else {
    updateFilterUI();
  }
  render();
  window.HistoryManager?.sync();
}

function handleLayeredEscape() {
  // Слой 1: активное редактирование текста или заметки
  if (window.TaskUI.cancelActiveEdit()) return;

  // Слой 2: открытый выпадающий поповер (закрываем только верхний слой, не трогая модалки)
  const hadOpenPopover = Boolean(
    isSortPopoverOpen() ||
    (profilePopover && !profilePopover.classList.contains("hidden")) ||
    !document.getElementById("tag-popover")?.classList.contains("hidden") ||
    !document.getElementById("hashtag-suggest")?.classList.contains("hidden") ||
    !document.getElementById("date-popover")?.classList.contains("hidden") ||
    !document.getElementById("priority-popover")?.classList.contains("hidden") ||
    !document.getElementById("board-jump-popover")?.classList.contains("hidden")
  );
  if (hadOpenPopover) {
    closeSortPopover();
    closeProfilePopover();
    window.TagUI.closePopover();
    window.TagUI.closeHashtagSuggest();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    window.BoardUI?.closeJumpPopover();
    return;
  }

  // Слой 3: поле поиска (первый Esc очищает запрос, второй — снимает фокус)
  if (document.activeElement === searchInput || document.activeElement === mobileSearchInput) {
    if ((filterState.search || "").trim()) {
      setSearchQuery("", "reset");
      return;
    }
    document.activeElement.blur();
    if (!DeviceManager.isDesktop()) {
      mobileSearchBar?.classList.add("hidden");
      syncSearchControlsUI();
    }
    return;
  }

  // Слой 4: инлайн-формы быстрого добавления или пустой раскрытый композер
  const hadBoardQuick = Boolean(document.querySelector("#upcoming-board .board-quick-form"));
  const hadCalQuick = Boolean(document.querySelector("#upcoming-calendar .board-quick-form"));
  if (hadBoardQuick) {
    window.BoardUI?.closeInlineAdd(true);
    return;
  }
  if (hadCalQuick) {
    window.CalendarUI?.closeQuickAdd(true);
    return;
  }
  if (composerEl?.classList.contains("is-expanded") && !input.value.trim()) {
    collapseComposer(false);
    return;
  }

  // Слой 5: открытые модальные окна (сначала закрываем верхнюю — теги поверх задачи)
  if (!document.getElementById("tag-modal")?.classList.contains("hidden")) {
    window.TagUI.closeModal(false);
    return;
  }
  if (window.TaskModalUI?.isOpen?.()) {
    window.TaskModalUI.close(false);
    return;
  }
  if (hotkeysModal && !hotkeysModal.classList.contains("hidden")) {
    closeHotkeysModal(false);
    return;
  }
  if (pwaManageModal && !pwaManageModal.classList.contains("hidden")) {
    closePwaManageModal(false);
    return;
  }
  if (!document.getElementById("changelog-modal")?.classList.contains("hidden")) {
    UpdateManager.closeChangelogModal(false);
    return;
  }
  if (!document.getElementById("tag-modal")?.classList.contains("hidden")) {
    window.TagUI.closeModal(false);
    return;
  }
  closeResetPasswordModal();
}

window.HotkeyManager?.init({
  isAppActive: () => !appScreen.classList.contains("hidden"),
  isAnyModalOpen: () => isAnyModalOpen(),
  isHotkeysModalOpen: () => Boolean(hotkeysModal && !hotkeysModal.classList.contains("hidden")),
  isDesktop: () => DeviceManager.isDesktop(),
  onEscape: () => handleLayeredEscape(),
  onAuthEnter: () => {
    if (
      !authScreen.classList.contains("hidden") &&
      resetPasswordModal?.classList.contains("hidden") &&
      guestWarningModal?.classList.contains("hidden")
    ) {
      authSubmit.click();
      return true;
    }
    return false;
  },
  onAction: (actionId) => {
    switch (actionId) {
      case "search":
        focusSearchInput();
        return true;
      case "undo":
        performGlobalUndo();
        return true;
      case "newTask":
        if (activePage !== "tasks") showPage("tasks");
        if (window.BoardUI?.isBoardActive(filterState.status)) {
          window.BoardUI.openTodayQuickAdd();
        } else if (window.BoardUI?.isMonthActive(filterState.status)) {
          window.CalendarUI?.openQuickAddFromHotkey();
        } else {
          expandComposer(true);
        }
        return true;
      case "toggleSidebar":
        setSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"));
        return true;
      case "mirrorSidebar":
        toggleSidebarSide();
        return true;
      case "goToday":
        navigateToStatusFilter("today");
        return true;
      case "goUpcoming":
        navigateToStatusFilter("upcoming");
        return true;
      case "goActive":
        navigateToStatusFilter("active");
        return true;
      case "goAll":
        navigateToStatusFilter("all");
        return true;
      case "goDone":
        navigateToStatusFilter("done");
        return true;
      case "goSettings":
        closeProfilePopover();
        showPage(activePage === "settings" ? "tasks" : "settings");
        return true;
      case "viewList":
      case "viewBoard":
      case "viewMonth": {
        if (activePage !== "tasks" || filterState.status !== "upcoming") return false;
        const map = { viewList: "list", viewBoard: "board", viewMonth: "month" };
        window.BoardUI?.setMode(map[actionId]);
        return true;
      }
      case "showHotkeys":
        if (hotkeysModal && !hotkeysModal.classList.contains("hidden")) {
          closeHotkeysModal(false);
        } else {
          openHotkeysModal(false);
        }
        return true;
      default:
        return false;
    }
  }
});

composerIdleHintBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  expandComposer(true);
  if (!input) return;
  const current = input.value;
  if (!current.endsWith("#")) {
    input.value = current ? `${current.trimEnd()} #` : "#";
  }
  const end = input.value.length;
  input.setSelectionRange(end, end);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

composerEl?.addEventListener("click", (e) => {
  if (e.target.closest("#composer-cancel-btn") || e.target.closest("#composer-idle-hint")) return;
  expandComposer(!e.target.closest("button"));
});

input.addEventListener("focus", () => expandComposer(false));
input.addEventListener("input", () => {
  expandComposer(false);
  updateComposerSubmitState();
});

input.addEventListener("keydown", (e) => {
  if (window.TagUI.handleComposerKeydown(e)) return;
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    addTodo();
  } else if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    collapseComposer(false);
  }
});

composerCancelBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  collapseComposer(true);
});

document.addEventListener("pointerdown", (e) => {
  if (!composerEl?.classList.contains("is-expanded")) return;
  if (composerEl.contains(e.target)) return;
  if (document.getElementById("tag-popover")?.contains(e.target)) return;
  if (document.getElementById("date-popover")?.contains(e.target)) return;
  if (document.getElementById("priority-popover")?.contains(e.target)) return;
  if (document.getElementById("tag-modal")?.contains(e.target)) return;
  if (!input.value.trim()) {
    collapseComposer(false);
  }
});

addBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  addTodo();
});
clearBtn.addEventListener("click", clearDone);
ComposerPlaceholder.init();
updateComposerSubmitState();

// Поиск по задачам (ПК и мобильная версия)
searchInput?.addEventListener("input", (e) => setSearchQuery(e.target.value, "desktop"));
searchClearBtn?.addEventListener("click", () => {
  setSearchQuery("", "reset");
  searchInput?.focus();
});

mobileSearchToggle?.addEventListener("click", () => {
  if (!mobileSearchBar) return;
  const willShow = mobileSearchBar.classList.contains("hidden");
  mobileSearchBar.classList.toggle("hidden", !willShow);
  syncSearchControlsUI();
  if (willShow) {
    mobileSearchInput?.focus();
  } else if ((filterState.search || "").trim()) {
    setSearchQuery("", "reset");
  }
});

mobileSearchInput?.addEventListener("input", (e) => setSearchQuery(e.target.value, "mobile"));
mobileSearchClearBtn?.addEventListener("click", () => {
  setSearchQuery("", "reset");
  mobileSearchInput?.focus();
});
syncSearchControlsUI();

// Подключение модуля сроков и времени (DatePickerUI)
window.DatePickerUI.init({
  getTodos: () => todos,
  getComposerDueDate: () => composerDueDate,
  getComposerDueTime: () => composerDueTime,
  setComposerDueDate: (dateKey, userEdited = false, timeVal = undefined) => {
    composerDueDate = dateKey || null;
    if (!composerDueDate) {
      composerDueTime = null;
    } else if (timeVal !== undefined) {
      composerDueTime = window.DateService?.normalizeTime(timeVal) || null;
    }
    if (userEdited) composerDueDirty = true;
    window.DatePickerUI.renderComposerDueButton();
  },
  onUpdateTodoDueDate: async (todoId, dateKey, timeVal = undefined) => {
    const cleanDate = dateKey || null;
    const patch = {
      due_date: cleanDate,
      updated_at: new Date().toISOString()
    };
    if (!cleanDate) {
      patch.due_time = null;
    } else if (timeVal !== undefined) {
      patch.due_time = window.DateService?.normalizeTime(timeVal) || null;
    }
    await updateTodoFields(todoId, patch);
  }
});

// Подключение модуля приоритетов (PriorityUI)
window.PriorityUI?.init({
  getTodos: () => todos,
  getComposerPriority: () => composerPriority,
  setComposerPriority: (nextPriority) => {
    composerPriority = window.PriorityService.normalize(nextPriority);
    window.PriorityUI.renderComposerButton();
  },
  onUpdateTodoPriority: async (todoId, nextPriority) => {
    await updateTodoFields(todoId, {
      priority: window.PriorityService.normalize(nextPriority),
      updated_at: new Date().toISOString()
    });
  }
});

// Подключение модуля доски по дням (BoardUI)
window.BoardUI?.init({
  getStatus: () => filterState.status,
  getActivePage: () => activePage,
  getTodos: () => todos,
  getTags: () => tags,
  onRequestRender: () => render(),
  onQuickAddTodo: async (rawText, dateKey, extra = {}) => {
    await insertTodo(rawText, {
      fromBoard: true,
      dueDate: dateKey,
      priority: extra.priority ?? null,
      tagIds: extra.tagIds || []
    });
  },
  onMoveTodoToDate: async (todoId, dateKey) => {
    await updateTodoFields(todoId, {
      due_date: dateKey || null,
      updated_at: new Date().toISOString()
    });
  }
});

// Подключение модуля календаря по месяцам (CalendarUI)
window.CalendarUI?.init({
  getStatus: () => filterState.status,
  getActivePage: () => activePage,
  getTodos: () => todos,
  getTags: () => tags,
  onRequestRender: () => render(),
  onToggleDone: (todo) => toggleDone(todo),
  onQuickAddTodo: async (rawText, dateKey, extra = {}) => {
    await insertTodo(rawText, {
      fromBoard: true,
      dueDate: dateKey,
      priority: extra.priority ?? null,
      tagIds: extra.tagIds || []
    });
  },
  onMoveTodoToDate: async (todoId, dateKey) => {
    await updateTodoFields(todoId, {
      due_date: dateKey || null,
      updated_at: new Date().toISOString()
    });
  }
});

// Подключение модуля навигации для боковых кнопок мыши (Mouse4/Mouse5) и свайпа «Назад»
function getActiveHistoryModal() {
  if (!document.getElementById("changelog-modal")?.classList.contains("hidden")) {
    return { type: "changelog" };
  }
  if (pwaManageModal && !pwaManageModal.classList.contains("hidden")) {
    return { type: "pwa-manage" };
  }
  if (hotkeysModal && !hotkeysModal.classList.contains("hidden")) {
    return { type: "hotkeys" };
  }
  if (!document.getElementById("tag-modal")?.classList.contains("hidden")) {
    return { type: "tag", editId: window.TagUI.getEditingTagId?.() || null };
  }
  if (window.TaskModalUI?.isOpen?.()) {
    return { type: "task", todoId: window.TaskModalUI.getOpenTodoId?.() || null };
  }
  return null;
}

window.HistoryManager.init({
  isReady: () => !appScreen.classList.contains("hidden"),

  captureState: () => ({
    page: activePage,
    status: filterState.status,
    tagIds: filterState.tagIds.slice(),
    untaggedOnly: Boolean(filterState.untaggedOnly),
    modal: getActiveHistoryModal()
  }),

  applyState: (snap) => {
    if (!snap) return;

    // Закрываем временные оверлеи и редактирование
    closeProfilePopover();
    closeSortPopover();
    window.TagUI.closePopover();
    window.TagUI.closeHashtagSuggest();
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    window.BoardUI?.closeJumpPopover();
    window.BoardUI?.closeInlineAdd(false);
    window.CalendarUI?.closeQuickAdd(false);
    window.TaskUI.cancelActiveEdit();
    if (composerEl?.classList.contains("is-expanded") && !input.value.trim()) {
      collapseComposer(false);
    }

    // Восстанавливаем фильтры (очищая теги, если какой-то успели удалить)
    const validIds = new Set(tags.map((t) => t.id));
    if (filterState.status !== (snap.status || "active")) recentlyCompletedIds.clear();
    filterState.status = snap.status || "active";
    filterState.tagIds = Array.isArray(snap.tagIds)
      ? snap.tagIds.filter((id) => validIds.has(id))
      : [];
    filterState.untaggedOnly = Boolean(snap.untaggedOnly);

    syncComposerInheritedTags(true);
    syncComposerInheritedDue(true);
    visibleCount = 25;

    showPage(snap.page === "settings" ? "settings" : "tasks", { skipHistory: true });
    render();

    // Синхронизируем модальные окна
    const modalType = snap.modal?.type || null;
    if (modalType !== "changelog") UpdateManager.closeChangelogModal(true);
    if (modalType !== "pwa-manage") closePwaManageModal(true);
    if (modalType !== "hotkeys") closeHotkeysModal(true);
    if (modalType !== "task") window.TaskModalUI?.close?.(true);
    if (modalType !== "tag") window.TagUI.closeModal(true);

    if (modalType === "changelog") {
      UpdateManager.openChangelogModal(true);
    } else if (modalType === "pwa-manage") {
      openPwaManageModal(true);
    } else if (modalType === "hotkeys") {
      openHotkeysModal(true);
    } else if (modalType === "task" && snap.modal?.todoId) {
      window.TaskModalUI?.open?.(snap.modal.todoId, { fromHistory: true });
    } else if (modalType === "tag") {
      const editId = snap.modal?.editId || null;
      if (!editId || validIds.has(editId)) {
        window.TagUI.openModal(editId, "", true);
      }
    }
  }
});

// Подключение модуля задач (TaskUI)
window.TaskUI.init({
  getTags: () => tags,
  getTodos: () => todos,
  onRequestRender: () => render(),
  onToggleDone: (todo) => toggleDone(todo),
  onTogglePin: (todo) => togglePin(todo),
  onPinPlacementChange: (nextMode) => {
    window.UserPrefs?.set("pinPlacement", normalizePinPlacement(nextMode));
    syncPinPlacementUI();
    render();
  },
  onUpdateTodo: (todoId, fields) => updateTodoFields(todoId, fields),
  onOpenTaskModal: (todoId, opts) => window.TaskModalUI?.open?.(todoId, opts),
  onCommitDelete: (id) => commitDeleteTodo(id)
});

// Подключение окна «Настройка задачи» (TaskModalUI)
window.TaskModalUI?.init({
  getTags: () => tags,
  getTodos: () => todos,
  onToggleDone: (todo) => toggleDone(todo),
  onTogglePin: (todo) => togglePin(todo),
  onUpdateTodo: (todoId, fields) => updateTodoFields(todoId, fields),
  onUpdateTodoTags: (todoId, nextIds) => updateTodoTags(todoId, nextIds),
  onRequestDelete: (todoId) => window.TaskUI.requestSoftDeleteById(todoId)
});

// ==========================================
// 8. ПОДКЛЮЧЕНИЕ МОДУЛЯ ТЕГОВ (TagUI)
// ==========================================
window.TagUI.init({
  getTags: () => tags,
  getTodos: () => todos,
  getFilterState: () => filterState,
  getActivePage: () => activePage,
  getComposerTagIds: () => composerTagIds,
  setComposerTagIds: (ids, userEdited = false) => {
    composerTagIds = ids.slice(0, window.TagService.MAX_TAGS_PER_TODO);
    if (userEdited) composerTagsDirty = true;
    window.TagUI.renderComposerButton();
  },

  onToggleTagFilter: (tagId, additive) => {
    window.FilterEngine.toggleTag(filterState, tagId, additive);
    syncComposerInheritedTags(true);
    visibleCount = 25;
    if (activePage !== "tasks") showPage("tasks", { skipHistory: true });
    render();
    window.HistoryManager?.push();
  },

  onRemoveTagFilter: (tagId) => {
    window.FilterEngine.removeTagFilter(filterState, tagId);
    syncComposerInheritedTags(true);
    visibleCount = 25;
    render();
    window.HistoryManager?.push();
  },

  onToggleUntaggedFilter: () => {
    window.FilterEngine.toggleUntagged(filterState);
    syncComposerInheritedTags(true);
    visibleCount = 25;
    if (activePage !== "tasks") showPage("tasks", { skipHistory: true });
    render();
    window.HistoryManager?.push();
  },

  onUpdateTodoTags: async (todoId, nextIds) => {
    await updateTodoTags(todoId, nextIds);
  },

  onSaveTag: async (payload, editId) => {
    const saved = await DataStore.saveTag(payload, editId, isGuest, currentUser?.uid);
    if (saved) {
      if (editId) {
        tags = tags.map(t => t.id === editId ? { ...t, ...saved } : t);
      } else if (!tags.some(t => t.id === saved.id)) {
        tags = [...tags, saved];
        // Если тег создан прямо из окна «Настройка задачи», сразу вешаем его на эту задачу
        const openTodoId = window.TaskModalUI?.getOpenTodoId?.();
        if (openTodoId) {
          const openTodo = todos.find((t) => t.id === openTodoId);
          if (openTodo) {
            const curIds = window.TagService.getTodoTagIds(openTodo);
            if (!curIds.includes(saved.id) && curIds.length < window.TagService.MAX_TAGS_PER_TODO) {
              await updateTodoTags(openTodoId, [...curIds, saved.id]);
              return saved;
            }
          }
        }
      }
      render();
    }
    return saved;
  },

  onDeleteTag: async (tagId) => {
    composerTagIds = composerTagIds.filter(id => id !== tagId);
    window.FilterEngine.removeTagFilter(filterState, tagId);
    tags = tags.filter(t => t.id !== tagId);
    todos = todos.map(t => {
      const nextIds = window.TagService.getTodoTagIds(t).filter(id => id !== tagId);
      return { ...t, tag_ids: nextIds, tag_id: nextIds[0] || null };
    });
    render();
    await DataStore.removeTag(tagId, isGuest, currentUser?.uid);
  }
});

// ==========================================
// ==========================================
// 10. УМНОЕ АВТООБНОВЛЕНИЕ PWA И «ЧТО НОВОГО» (UpdateManager)
// ==========================================
const UpdateManager = {
  FALLBACK_VERSION: "1.11.0",
  FALLBACK_CHANGELOG: [
    {
      version: "1.11.0",
      date: "02.01.2027",
      title: "Настройка задачи, живые сроки со временем, ветки дней и быстрое редактирование",
      items: [
        "Добавлено отдельное окно «Настройка задачи»: название, заметка со ссылками, срок и время, приоритет, теги, закреп и полные метаданные.",
        "В сроках появился выбор точного времени (ЧЧ:ММ + пресеты), снятие даты повторным кликом и живое отслеживание просрочки в реальном времени с тремя режимами в Настройках: По времени, Мягко (жёлтый бейдж до полуночи) или По дате.",
        "Во всех списках задачи разложены по цветным веткам-таймлайнам по дням (с адаптированной палитрой для тёмной и светлой тем) и тремя режимами закреплённых задач: компактная полка-навигатор сверху с переходом к дню, отдельный блок сверху или только внутри своего дня.",
        "Прямо на карточке доступны быстрое редактирование названия и заметки, сворачивание длинных текстов (до 600 символов), кнопка тегов, мягкое выполнение на месте до смены вкладки, отмена по Ctrl+Z и настройка быстрых кнопок карточки."
      ]
    },
    {
      version: "1.10.1",
      date: "01.01.2027",
      title: "Кастомизация панели, сортировка, авто-история и горячие клавиши",
      items: [
        "Боковая панель на ПК получила ресайз мышкой за край (двойной клик возвращает стандартную ширину) и зеркальный перенос «Слева ⇄ Справа» (в шапке панели, меню профиля и Настройках).",
        "Клик по логотипу «To-Do List» мгновенно возвращает на главную вкладку «Активные» со сбросом фильтров.",
        "Боковые кнопки мыши (Mouse4 / Mouse5) и свайп назад переведены на авто-адаптивную историю: откатывают переходы между «Список / Доска / Месяц», перелистывание месяцев и модалки.",
        "Добавлена сортировка задач в списке (по умолчанию, по приоритету, по сроку, новые, старые, по алфавиту) с сохранением выбора.",
        "Вынесена модульная система горячих клавиш (работает на любой раскладке, без залипаний): Ctrl+B, Ctrl+Shift+B, Ctrl+K / /, N, 1–3 в «Предстоящих», Alt+1–5, Alt+S и шпаргалка по клавише ?, а также послойное закрытие по Esc."
      ]
    },
    {
      version: "1.10.0",
      date: "31.12.2026",
      title: "Режим «Месяц», прошедшие дни недели и праздники",
      items: [
        "В разделе «Предстоящие» («Сроки» на телефоне) добавлен режим «Месяц» с единым переключателем «Список | Доска | Месяц» (кнопки на ПК закреплены слева и не смещаются при смене вида).",
        "На ПК календарь построен в двухколоночном формате: сетка месяца слева (с полосками задач, Drag & Drop и выполненными задачами) + плавно сворачиваемая панель выбранного дня и блок «Ближайшие в месяце» справа.",
        "На телефоне — компактный календарь со свайпом месяцев, цветными точками приоритетов и полным списком задач дня (включая выполненные) под сеткой.",
        "На Доске сохраняются прошедшие дни текущей недели (Пн–Вчера) слева от «Сегодня» с выполненными задачами, а выпадающий мини-календарь переработан под чистый выбор даты.",
        "В Доске и Календаре добавлены спокойные пометки главных праздничных дней (включая Новый год, Рождество, Пасху и Троицу с авторасчётом по году)."
      ]
    },
    {
      version: "1.9.0",
      date: "28.12.2026",
      title: "Доска «Предстоящие» по дням и Drag & Drop",
      items: [
        "В разделе «Предстоящие» добавлена открытая доска по дням в стиле Todoist с переключателем «Список / Доска».",
        "Верхняя панель доски включает выбор месяца/даты с мини-календарём, блок навигации «‹ Сегодня ›» и свободную прокрутку вперёд на недели и месяцы.",
        "Добавлено перетаскивание задач мышкой между днями (Drag & Drop) на ПК — дата срока обновляется автоматически.",
        "На карточках в «Предстоящих» и «Сегодня» появилась кнопка снятия срока — задача убирается из расписания в 1 клик, оставаясь в «Активных».",
        "Быстрое добавление задачи внутри колонки поддерживает кнопки приоритета (P1–P3) и тегов, а также живые подсказки при вводе # и !."
      ]
    },
    {
      version: "1.8.0",
      date: "26.12.2026",
      title: "Приоритеты задач (P1 / P2 / P3)",
      items: [
        "Добавлены 3 уровня приоритета: Высокий (P1), Средний (P2), Низкий (P3) и режим без приоритета.",
        "Чекбокс и тонкий индикатор по левому краю карточки окрашиваются в цвет приоритета — важность считывается мгновенно без визуального шума.",
        "Выбор приоритета в 1 клик через флажок в композере и на карточке задачи (с быстрым выбором клавишами 1 / 2 / 3 / 0 и токенами !1, !2, !3 при вводе).",
        "Умная сортировка автоматически поднимает более важные задачи выше внутри списков «Активные», «Сегодня» и внутри каждого дня в «Сроках»."
      ]
    },
    {
      version: "1.7.4",
      date: "26.12.2026",
      title: "Многострочное редактирование задач и метаданные",
      items: [
        "Поле редактирования названия задачи стало многострочным и автоматически подстраивается под длину текста — длинные задачи больше не обрезаются.",
        "При открытии редактирования курсор сразу устанавливается в конец текста без выделения.",
        "Дата последнего изменения задачи сохраняется в базе и отображается во всплывающей подсказке при наведении на дату создания.",
        "Обновлены метаданные, заголовки и Open Graph-превью приложения для мессенджеров."
      ]
    },
    {
      version: "1.7.3",
      date: "26.12.2026",
      title: "Улучшения мобильной версии",
      items: [
        "Кнопка «Настройки» на телефоне перенесена в правый верхний угол рядом с темой, а нижняя панель убрана для экономии места.",
        "Убрана дублирующаяся кнопка смены темы в шапке Настроек — вместо неё добавлена кнопка возврата «Задачи».",
        "Зафиксирован масштаб экрана на мобильных (без случайного зума при вводе текста и горизонтального сдвига).",
        "Обновлена и освежена инструкция установки приложения на iPhone."
      ]
    },
    {
      version: "1.7.2",
      date: "25.12.2026",
      title: "Обновлённый экран входа и регистрации",
      items: [
        "Минималистичная карточка авторизации с тонкой стеклянной обводкой, акцентной линией сверху и подписью о синхронизации.",
        "Ровные 2 вкладки «Войти / Регистрация» в одну строку, гостевой режим вынесен аккуратной ссылкой вниз.",
        "Кнопка «Войти через Google» поднята наверх, в поля Email и Пароль добавлены иконки.",
        "Кнопка входа переведена на спокойный матовый акцент с мягким свечением при наведении."
      ]
    },
    {
      version: "1.7.1",
      date: "25.12.2026",
      title: "Поддержка боковых кнопок мыши (Назад / Вперёд)",
      items: [
        "Добавлен независимый модуль js/history.js на базе History API для навигации кнопками мыши (Mouse4 / Mouse5) и свайпом «Назад» на телефоне.",
        "Кнопки «Назад / Вперёд» переключают списки, фильтры тегов, раздел Настроек и закрывают/открывают модальные окна без выхода из приложения.",
        "Добавлена защитная точка входа — случайный клик «Назад» на первом экране не выкидывает из PWA."
      ]
    },
    {
      version: "1.7.0",
      date: "25.12.2026",
      title: "Поиск, горячие клавиши и сроки задач",
      items: [
        "Мгновенный поиск по тексту задач, заметкам и названиям тегов (в шапке ПК и выдвижной строке на телефоне).",
        "Горячие клавиши на ПК: / или Ctrl+K — фокус в поиск, N — новая задача, Esc — сброс и закрытие.",
        "Сроки выполнения (due_date) с быстрым выбором «Сегодня / Завтра / Выходные / След. неделя» и встроенным мини-календарём.",
        "Новые списки «Сегодня» (с просроченными) и «Предстоящие» в боковой панели и на мобильном.",
        "Автоподстановка срока «Сегодня» при создании задачи внутри списка «Сегодня» и отдельный модуль js/dates.js."
      ]
    },
    {
      version: "1.6.0",
      date: "25.12.2026",
      title: "Новый композер задач, #-подсказки и плавный список",
      items: [
        "Раскрывающийся композер в стиле Todoist с растущим полем ввода, кнопкой «+ Тег», интерактивной плашкой #тег и подсветкой кнопки «Добавить».",
        "Умные анимированные подсказки в покое с плавным переходом к «Добавить задачу…» при открытии поля.",
        "Автонаследование активного тега фильтра и живые #-подсказки при вводе.",
        "Убрано мерцание списка при смене тегов: точечное обновление карточек и анимация только для новых задач.",
        "Редактор заметки закрывается и автосохраняется по клику вне поля.",
        "Лёгкие отдельные карточки с текстом на всю ширину и всплывающей панелью действий при наведении."
      ]
    },
    {
      version: "1.5.0",
      date: "24.12.2026",
      title: "Удобные карточки задач, заметки, Pin и Undo",
      items: [
        "Редактирование текста задач на месте (двойной клик на ПК или кнопка правки).",
        "Заметки внутри задач с переносами строк и автоматическими кликабельными ссылками.",
        "Закрепление важных задач (Pin) в верхней части списка.",
        "Отмена удаления (Undo) с 5-секундной плашкой внизу экрана.",
        "Компактные даты с полной подсказкой при наведении и фиксация шапки/ввода на ПК.",
        "Логика карточек вынесена в отдельный модуль js/tasks.js."
      ]
    },
    {
      version: "1.4.0",
      date: "24.12.2026",
      title: "Полный рефакторинг тегов и модульная структура",
      items: [
        "Мультитеги на задачу (до 4 тегов), фильтр «Без тега» и быстрый ввод через #тег.",
        "Новый дизайн тегов в стиле Linear / GitHub Labels и набор монохромных SVG-иконок вместо эмодзи.",
        "Плавающий поповер с поиском и мгновенным созданием тегов прямо на месте.",
        "Обновлённая модалка тега и строковый раздел «Теги» в Настройках с подсчётом задач.",
        "Логика тегов и фильтрации вынесена в отдельные модули в папке js/."
      ]
    },
    {
      version: "1.3.0",
      date: "24.12.2026",
      title: "Удобный док и прозрачные обновления",
      items: [
        "Нижняя панель сайдбара на ПК в стиле Discord: быстрые кнопки темы и настроек в 1 клик.",
        "Индикатор доступного обновления на иконке настроек.",
        "Живая кнопка проверки обновлений с анимацией и всплывающей подсказкой.",
        "Окно «Что нового» с историей изменений прямо в настройках.",
        "Строка установки/управления PWA теперь видна всегда и не пропадает в браузере."
      ]
    },
    {
      version: "1.2.0",
      date: "24.12.2026",
      title: "Сброс пароля и автообновления PWA",
      items: [
        "Добавлен сброс пароля на экране входа и внутри настроек аккаунта.",
        "Внедрён Network-First Service Worker и система автообновлений через version.json.",
        "Блок «Аккаунт» перенесён в нижнюю часть настроек."
      ]
    }
  ],
  CHECK_COOLDOWN_MS: 5 * 60 * 1000,
  POLL_INTERVAL_MS: 10 * 60 * 1000,
  MIN_MANUAL_CHECK_MS: 650,
  STORAGE_VERSION_KEY: "app_installed_version",
  STORAGE_CHANGELOG_KEY: "app_cached_changelog",
  SESSION_RELOAD_KEY: "app_manual_reloaded_version",

  sessionVersion: null,
  changelog: [],
  pendingUpdate: null,
  dismissedVersion: null,
  lastCheckAt: 0,
  isChecking: false,
  swReg: null,
  autoHideTimer: null,

  els: {
    badge: document.getElementById("app-version-badge"),
    statusDesc: document.getElementById("update-status-desc"),
    rowIcon: document.getElementById("update-row-icon"),
    checkBtn: document.getElementById("check-update-btn"),
    openChangelogBtn: document.getElementById("open-changelog-btn"),
    changelogModal: document.getElementById("changelog-modal"),
    changelogList: document.getElementById("changelog-list"),
    changelogCurrentPill: document.getElementById("changelog-current-pill"),
    changelogCloseBtn: document.getElementById("changelog-close-btn"),
    toast: document.getElementById("update-toast"),
    toastIcon: document.getElementById("update-toast-icon"),
    toastTitle: document.getElementById("update-toast-title"),
    toastMessage: document.getElementById("update-toast-message"),
    toastActions: document.getElementById("update-toast-actions"),
    toastApply: document.getElementById("update-toast-apply"),
    toastLater: document.getElementById("update-toast-later"),
    toastClose: document.getElementById("update-toast-close")
  },

  refreshIconSvg(spinning = false) {
    return `<svg class="btn-refresh-icon${spinning ? " spinning" : ""}" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`;
  },

  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  },

  formatNowTime() {
    return new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  },

  async fetchRemoteVersion() {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: "no-store",
      credentials: "same-origin"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const version = String(data.version || "").trim();
    if (!version) throw new Error("Empty version");
    const type = ["minor", "major", "critical"].includes(data.type) ? data.type : "minor";
    const message = String(data.message || "").trim();
    const changelog = Array.isArray(data.changelog) ? data.changelog : null;
    return { version, type, message, changelog };
  },

  loadCachedChangelog() {
    try {
      const raw = localStorage.getItem(this.STORAGE_CHANGELOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch (_) {}
    return this.FALLBACK_CHANGELOG;
  },

  saveChangelog(entries) {
    if (Array.isArray(entries) && entries.length) {
      this.changelog = entries;
      try {
        localStorage.setItem(this.STORAGE_CHANGELOG_KEY, JSON.stringify(entries));
      } catch (_) {}
    }
  },

  setBadge(version) {
    if (this.els.badge && version) {
      this.els.badge.textContent = `v${version}`;
    }
    if (this.els.changelogCurrentPill && version) {
      this.els.changelogCurrentPill.textContent = `v${version}`;
    }
  },

  setStatus(text, tone = "") {
    if (!this.els.statusDesc) return;
    this.els.statusDesc.textContent = text;
    this.els.statusDesc.className = "settings-row-desc" + (tone ? ` status-${tone}` : "");
  },

  setCheckingVisual(active) {
    this.els.rowIcon?.classList.toggle("is-spinning", active);
    const btn = this.els.checkBtn;
    if (!btn) return;
    btn.disabled = active;
    if (active) {
      btn.className = "settings-outline-btn";
      btn.innerHTML = `${this.refreshIconSvg(true)}<span>Проверяем…</span>`;
    }
  },

  setSettingsActionMode(hasUpdate, version = "") {
    const btn = this.els.checkBtn;
    this.els.rowIcon?.classList.toggle("has-update", hasUpdate);
    dockUpdateDot?.classList.toggle("hidden", !hasUpdate);
    mobileUpdateDot?.classList.toggle("hidden", !hasUpdate);

    if (!btn) return;
    if (hasUpdate) {
      btn.className = "settings-accent-btn";
      btn.innerHTML = `<span>Обновить до v${escapeHtml(version)}</span>`;
    } else {
      btn.className = "settings-outline-btn";
      btn.innerHTML = `${this.refreshIconSvg(false)}<span>Проверить</span>`;
    }
  },

  renderChangelog() {
    const container = this.els.changelogList;
    if (!container) return;

    const currentVer = this.sessionVersion || localStorage.getItem(this.STORAGE_VERSION_KEY) || this.FALLBACK_VERSION;
    const entries = this.changelog.length ? this.changelog : this.loadCachedChangelog();

    container.innerHTML = entries.map((entry) => {
      const isCurrent = entry.version === currentVer;
      const itemsHtml = (entry.items || []).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
      return `
        <article class="changelog-entry ${isCurrent ? "is-current" : ""}">
          <div class="changelog-entry-head">
            <span class="changelog-entry-ver">
              v${escapeHtml(entry.version)}
              ${isCurrent ? '<span class="changelog-current-tag">Текущая</span>' : ""}
            </span>
            ${entry.date ? `<span class="changelog-entry-date">${escapeHtml(entry.date)}</span>` : ""}
          </div>
          ${entry.title ? `<p class="changelog-entry-title">${escapeHtml(entry.title)}</p>` : ""}
          ${itemsHtml ? `<ul class="changelog-items">${itemsHtml}</ul>` : ""}
        </article>
      `;
    }).join("");
  },

  openChangelogModal(fromHistory = false) {
    this.renderChangelog();
    this.els.changelogModal?.classList.remove("hidden");
    if (fromHistory !== true) {
      window.HistoryManager?.push();
    }
  },

  closeChangelogModal(fromHistory = false) {
    const wasOpen = Boolean(this.els.changelogModal && !this.els.changelogModal.classList.contains("hidden"));
    this.els.changelogModal?.classList.add("hidden");
    if (wasOpen && fromHistory !== true) {
      window.HistoryManager?.notifyModalClosed();
    }
  },

  prefetchInServiceWorker(timeoutMs = 2500) {
    return new Promise((resolve) => {
      const worker = navigator.serviceWorker?.controller || this.swReg?.active;
      if (!worker) {
        resolve();
        return;
      }

      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          resolve();
        }
      };

      const timer = setTimeout(finish, timeoutMs);
      try {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
          clearTimeout(timer);
          finish();
        };
        worker.postMessage({ type: "PREFETCH_UPDATE" }, [channel.port2]);
      } catch (_) {
        clearTimeout(timer);
        finish();
      }
    });
  },

  hideToast(rememberDismiss = false) {
    if (this.autoHideTimer) {
      clearTimeout(this.autoHideTimer);
      this.autoHideTimer = null;
    }
    if (rememberDismiss && this.pendingUpdate) {
      this.dismissedVersion = this.pendingUpdate.version;
    }
    this.els.toast?.classList.add("hidden");
  },

  showToast({
    mode,
    title,
    message,
    applyLabel = "Обновить",
    laterLabel = "Позже",
    showActions = true,
    showLater = true,
    onApply = null,
    autoHideMs = 0
  }) {
    const { toast, toastIcon, toastTitle, toastMessage, toastActions, toastApply, toastLater } = this.els;
    if (!toast) return;

    if (this.autoHideTimer) {
      clearTimeout(this.autoHideTimer);
      this.autoHideTimer = null;
    }

    toast.classList.remove("mode-major", "mode-critical", "mode-changelog", "mode-info");
    toast.classList.add(`mode-${mode}`);

    if (toastIcon) {
      if (mode === "changelog" || mode === "info") {
        toastIcon.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
      } else if (mode === "critical") {
        toastIcon.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
      } else {
        toastIcon.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`;
      }
    }

    if (toastTitle) toastTitle.textContent = title;
    if (toastMessage) {
      toastMessage.textContent = message;
      toastMessage.classList.toggle("hidden", !message);
    }
    if (toastActions) {
      toastActions.classList.toggle("hidden", !showActions);
    }
    if (toastApply) {
      toastApply.disabled = false;
      toastApply.textContent = applyLabel;
      toastApply.onclick = onApply || (() => this.applyPendingUpdate());
    }
    if (toastLater) {
      toastLater.textContent = laterLabel;
      toastLater.classList.toggle("hidden", !showLater);
    }

    toast.classList.remove("hidden");

    if (autoHideMs > 0) {
      this.autoHideTimer = setTimeout(() => this.hideToast(false), autoHideMs);
    }
  },

  async applyPendingUpdate() {
    if (this.els.toastApply) {
      this.els.toastApply.disabled = true;
      this.els.toastApply.textContent = "Обновляем…";
    }
    if (this.els.checkBtn) {
      this.els.checkBtn.disabled = true;
      this.els.checkBtn.innerHTML = `${this.refreshIconSvg(true)}<span>Обновляем…</span>`;
    }

    if (this.pendingUpdate?.version) {
      sessionStorage.setItem(this.SESSION_RELOAD_KEY, this.pendingUpdate.version);
    }

    try {
      await this.swReg?.update();
    } catch (_) {}

    await this.prefetchInServiceWorker(2500);
    window.location.reload();
  },

  async check({ isInitial = false, manual = false } = {}) {
    if (this.isChecking) return;

    const now = Date.now();
    if (!isInitial && !manual && now - this.lastCheckAt < this.CHECK_COOLDOWN_MS) {
      return;
    }

    this.isChecking = true;
    this.lastCheckAt = now;

    if (manual) {
      this.setCheckingVisual(true);
      this.setStatus("Проверяем наличие обновлений…");
    }

    if (!isInitial) {
      this.swReg?.update().catch(() => {});
    }

    try {
      const [remote] = manual
        ? await Promise.all([this.fetchRemoteVersion(), this.sleep(this.MIN_MANUAL_CHECK_MS)])
        : [await this.fetchRemoteVersion()];

      if (remote.changelog) {
        this.saveChangelog(remote.changelog);
      }

      if (isInitial) {
        const prevInstalled = localStorage.getItem(this.STORAGE_VERSION_KEY);
        const manualReloaded = sessionStorage.getItem(this.SESSION_RELOAD_KEY);
        if (manualReloaded) sessionStorage.removeItem(this.SESSION_RELOAD_KEY);

        this.sessionVersion = remote.version;
        localStorage.setItem(this.STORAGE_VERSION_KEY, remote.version);
        this.setBadge(remote.version);
        this.setStatus("Установлена актуальная версия", "ok");
        this.setSettingsActionMode(false);

        if (
          prevInstalled &&
          prevInstalled !== remote.version &&
          manualReloaded !== remote.version &&
          (remote.type === "major" || remote.type === "critical") &&
          remote.message
        ) {
          this.showToast({
            mode: "changelog",
            title: `Обновлено до v${remote.version}`,
            message: remote.message,
            applyLabel: "Что нового",
            showActions: true,
            showLater: false,
            onApply: () => {
              this.hideToast(false);
              this.openChangelogModal();
            },
            autoHideMs: 10000
          });
        }
        return;
      }

      if (!this.sessionVersion) {
        this.sessionVersion = localStorage.getItem(this.STORAGE_VERSION_KEY) || this.FALLBACK_VERSION;
      }

      if (remote.version === this.sessionVersion) {
        this.pendingUpdate = null;
        this.setBadge(remote.version);
        this.setSettingsActionMode(false);
        this.setStatus(
          manual
            ? `Проверено в ${this.formatNowTime()} • установлена последняя версия`
            : "Установлена актуальная версия",
          "ok"
        );

        if (manual) {
          this.showToast({
            mode: "info",
            title: "Обновлений нет",
            message: `У вас уже установлена последняя версия v${remote.version}.`,
            showActions: false,
            autoHideMs: 3600
          });
        }
        return;
      }

      // Найдена новая версия, пока приложение открыто
      this.pendingUpdate = remote;
      this.prefetchInServiceWorker(2500);

      const statusLine = remote.message
        ? `Доступна v${remote.version} — ${remote.message}`
        : `Доступна новая версия v${remote.version}`;
      this.setStatus(statusLine, "update");
      this.setSettingsActionMode(true, remote.version);

      if (remote.type === "critical") {
        if (manual || this.dismissedVersion !== remote.version) {
          this.showToast({
            mode: "critical",
            title: `Важное обновление v${remote.version}`,
            message: remote.message || "Рекомендуем обновиться сейчас для стабильной работы.",
            applyLabel: "Обновить сейчас",
            showActions: true
          });
        }
      } else if (remote.type === "major" || manual) {
        if (manual || this.dismissedVersion !== remote.version) {
          this.showToast({
            mode: "major",
            title: `Вышло обновление v${remote.version}`,
            message: remote.message || "Рекомендуем обновиться, чтобы получить новые возможности.",
            applyLabel: "Обновить",
            showActions: true
          });
        }
      } else {
        this.setStatus(`Готова v${remote.version} — применится при следующем запуске`, "update");
      }
    } catch (_) {
      if (isInitial) {
        this.sessionVersion = localStorage.getItem(this.STORAGE_VERSION_KEY) || this.FALLBACK_VERSION;
        this.setBadge(this.sessionVersion);
        this.setStatus("Офлайн-режим • проверка при подключении");
      } else if (manual) {
        this.setStatus("Не удалось проверить обновления — проверьте интернет", "error");
        this.showToast({
          mode: "critical",
          title: "Нет связи с сервером",
          message: "Проверьте подключение к интернету и попробуйте снова.",
          showActions: false,
          autoHideMs: 4000
        });
      }
    } finally {
      this.isChecking = false;
      this.setCheckingVisual(false);
      if (this.els.checkBtn) {
        this.els.checkBtn.disabled = false;
        if (!this.pendingUpdate) {
          this.setSettingsActionMode(false);
        } else {
          this.setSettingsActionMode(true, this.pendingUpdate.version);
        }
      }
    }
  },

  init() {
    this.changelog = this.loadCachedChangelog();
    const initialKnown = localStorage.getItem(this.STORAGE_VERSION_KEY) || this.FALLBACK_VERSION;
    this.setBadge(initialKnown);

    this.els.checkBtn?.addEventListener("click", () => {
      if (this.pendingUpdate) {
        this.applyPendingUpdate();
      } else {
        this.check({ manual: true });
      }
    });

    this.els.openChangelogBtn?.addEventListener("click", () => this.openChangelogModal());
    this.els.changelogCloseBtn?.addEventListener("click", () => this.closeChangelogModal());
    this.els.changelogModal?.addEventListener("click", (e) => {
      if (e.target === this.els.changelogModal) this.closeChangelogModal();
    });

    this.els.toastLater?.addEventListener("click", () => this.hideToast(true));
    this.els.toastClose?.addEventListener("click", () => this.hideToast(true));

    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("./sw.js", { updateViaCache: "none" })
          .then((reg) => {
            this.swReg = reg;
          })
          .catch((err) => console.warn("SW registration skipped:", err));
      });
    }

    this.check({ isInitial: true });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        this.check();
      }
    });

    window.addEventListener("online", () => this.check());
    setInterval(() => this.check(), this.POLL_INTERVAL_MS);
  }
};

UpdateManager.init();
