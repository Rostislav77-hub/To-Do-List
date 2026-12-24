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
    if (isGuest || !hasCloud || !userId) return this.getLocalTodos();
    try {
      const snap = await userTodosRef(userId).orderBy("created_at", "desc").get();
      return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error("Ошибка загрузки задач:", error);
      return [];
    }
  },

  async createTodo(text, tagId, isGuest, userId) {
    const payload = {
      text,
      done: false,
      created_at: new Date().toISOString(),
      done_at: null,
      tag_id: tagId || null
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
    if (isGuest || !hasCloud || !userId) return this.getLocalTags();
    try {
      const snap = await userTagsRef(userId).orderBy("created_at", "asc").get();
      return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error("Ошибка загрузки тегов:", error);
      return [];
    }
  },

  async saveTag(tagPayload, editingId, isGuest, userId) {
    if (isGuest || !hasCloud || !userId) {
      const localTags = this.getLocalTags();
      if (editingId) {
        const updated = localTags.map(t => t.id === editingId ? { ...t, ...tagPayload } : t);
        this.saveLocalTags(updated);
      } else {
        localTags.push({
          id: "tag_" + Date.now(),
          ...tagPayload,
          created_at: new Date().toISOString()
        });
        this.saveLocalTags(localTags);
      }
      return;
    }

    try {
      if (editingId) {
        await userTagsRef(userId).doc(editingId).update(tagPayload);
      } else {
        await userTagsRef(userId).add({
          ...tagPayload,
          created_at: new Date().toISOString()
        });
      }
    } catch (error) {
      console.error("Ошибка сохранения тега:", error);
    }
  },

  async removeTag(tagId, isGuest, userId) {
    if (isGuest || !hasCloud || !userId) {
      const localTags = this.getLocalTags().filter(t => t.id !== tagId);
      this.saveLocalTags(localTags);
      const localTodos = this.getLocalTodos().map(t => t.tag_id === tagId ? { ...t, tag_id: null } : t);
      this.saveLocalTodos(localTodos);
      return;
    }

    try {
      const batch = window.fbDb.batch();
      const linkedTodos = await userTodosRef(userId).where("tag_id", "==", tagId).get();
      linkedTodos.forEach(doc => batch.update(doc.ref, { tag_id: null }));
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
const themeBtns = document.querySelectorAll(".theme-btn");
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
const desktopActiveTagBar = document.getElementById("desktop-active-tag-bar");
const desktopActiveTagPill = document.getElementById("desktop-active-tag-pill");
const sidebarCollapseBtn = document.getElementById("sidebar-collapse-btn");
const sidebarCountActive = document.getElementById("sidebar-count-active");
const sidebarCountAll = document.getElementById("sidebar-count-all");
const sidebarCountDone = document.getElementById("sidebar-count-done");
const sidebarAvatar = document.getElementById("sidebar-avatar");
const sidebarStatusDot = document.getElementById("sidebar-status-dot");
const sidebarUserEmail = document.getElementById("sidebar-user-email");
const sidebarUserStatus = document.getElementById("sidebar-user-status");
const sidebarUserCard = document.getElementById("sidebar-user-card");
const profilePopover = document.getElementById("profile-popover");
const dockSettingsBtn = document.getElementById("dock-settings-btn");
const dockUpdateDot = document.getElementById("dock-update-dot");
const popoverAccountEmail = document.getElementById("popover-account-email");
const popoverAccountSub = document.getElementById("popover-account-sub");
const popoverChangelogBtn = document.getElementById("popover-changelog-btn");
const popoverThemeLabel = document.getElementById("popover-theme-label");
const popoverAuthBtn = document.getElementById("popover-auth-btn");
const popoverAuthLabel = document.getElementById("popover-auth-label");

let todos = [];
let tags = [];
let activePage = "tasks";
let activeFilter = "active";
let activeTagFilter = null;
let selectedTagId = null;
let editingTagId = null;
let selectedColor = "#4A90D9";

let activeTab = "login";
let currentUser = null;
let isGuest = false;
let savedLoginEmail = "";
let visibleCount = 10;

let unsubTodos = null;
let unsubTags = null;

// ==========================================
// 4. САЙДБАР (MINI-RAIL), МЕНЮ ПРОФИЛЯ, ТЕМА И НАВИГАЦИЯ
// ==========================================
function setSidebarCollapsed(collapsed) {
  document.body.classList.toggle("sidebar-collapsed", collapsed);
  localStorage.setItem("sidebar_collapsed", collapsed ? "true" : "false");
  if (sidebarCollapseBtn) {
    sidebarCollapseBtn.title = collapsed ? "Развернуть панель (Ctrl+B)" : "Свернуть панель (Ctrl+B)";
  }
}

setSidebarCollapsed(localStorage.getItem("sidebar_collapsed") === "true");

sidebarCollapseBtn?.addEventListener("click", () => {
  setSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"));
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && DeviceManager.isDesktop() && !appScreen.classList.contains("hidden")) {
    e.preventDefault();
    setSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"));
  }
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
  const root = document.documentElement;
  let actualTheme = theme;

  if (theme === "system") {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    actualTheme = dark ? "dark" : "light";
  }
  root.setAttribute("data-theme", actualTheme);

  themeBtns.forEach(b => b.classList.toggle("active", b.dataset.theme === theme));
  localStorage.setItem("theme", theme);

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

function showPage(page) {
  activePage = page;
  pageTasks.classList.toggle("hidden", page !== "tasks");
  pageSettings.classList.toggle("hidden", page !== "settings");
  navBtns.forEach(b => b.classList.toggle("active", b.dataset.page === page));
  dockSettingsBtn?.classList.toggle("active", page === "settings");
  if (dockSettingsBtn) {
    dockSettingsBtn.title = page === "settings" ? "Вернуться к задачам" : "Настройки";
  }
  updateFilterUI();
  renderTagFilters();
}

navBtns.forEach(btn => btn.addEventListener("click", () => showPage(btn.dataset.page)));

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

document.getElementById("pwa-manage-btn")?.addEventListener("click", () => {
  pwaManageModal?.classList.remove("hidden");
});

document.getElementById("pwa-manage-close-btn")?.addEventListener("click", () => {
  pwaManageModal?.classList.add("hidden");
});

pwaManageModal?.addEventListener("click", (e) => {
  if (e.target === pwaManageModal) pwaManageModal.classList.add("hidden");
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
      const newRef = userTagsRef(userId).doc();
      tagIdMap[t.id] = newRef.id;
      batch.set(newRef, {
        name: t.name,
        color: t.color,
        emoji: t.emoji || "",
        created_at: t.created_at || new Date().toISOString()
      });
    });

    localTodos.forEach(t => {
      const newRef = userTodosRef(userId).doc();
      batch.set(newRef, {
        text: t.text,
        done: !!t.done,
        created_at: t.created_at || new Date().toISOString(),
        done_at: t.done_at || null,
        tag_id: t.tag_id && tagIdMap[t.tag_id] ? tagIdMap[t.tag_id] : null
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
  showPage("tasks");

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
  selectedTagId = null;
  activeTagFilter = null;
  updateTagPickBtn();

  activeTab = "login";
  localStorage.removeItem("guest_mode_active");
  authTabs.forEach(t => t.classList.toggle("active", t.dataset.tab === "login"));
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

    authTabs.forEach(t => t.classList.toggle("active", t.dataset.tab === activeTab));
    authSubmit.textContent = activeTab === "login" ? "Войти" : "Зарегистрироваться";
    authError.textContent = "";
    forgotPasswordBtn?.classList.toggle("hidden", activeTab !== "login");
    forgotPasswordBtn?.classList.remove("highlight");
  });
});

guestContinueBtn?.addEventListener("click", () => {
  guestWarningModal.classList.add("hidden");
  authTabs.forEach(t => t.classList.toggle("active", t.dataset.tab === "guest"));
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
function subscribeRealtime(userId) {
  unsubscribeRealtime();

  unsubTags = userTagsRef(userId)
    .orderBy("created_at", "asc")
    .onSnapshot(
      (snap) => {
        tags = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderTagFilters();
        renderTagsList();
        render();
      },
      (err) => console.error("Realtime tags error:", err)
    );

  unsubTodos = userTodosRef(userId)
    .orderBy("created_at", "desc")
    .onSnapshot(
      (snap) => {
        todos = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderTagFilters();
        render();
      },
      (err) => console.error("Realtime todos error:", err)
    );
}

async function loadTodos() {
  todos = await DataStore.fetchTodos(isGuest, currentUser?.uid);
  renderTagFilters();
  render();
}

async function insertTodo(text) {
  const tagToAttach = selectedTagId;
  selectedTagId = null;
  updateTagPickBtn();

  const created = await DataStore.createTodo(text, tagToAttach, isGuest, currentUser?.uid);
  if (created && isGuest) {
    todos = DataStore.getLocalTodos();
    renderTagFilters();
    render();
  }
}

function formatDate(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const date = d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
  return `${time} · ${date}`;
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const iconCreated = `<svg width="11" height="11" viewBox="0 0 11 11" fill="none"><circle cx="5.5" cy="5.5" r="4.5" stroke="currentColor" stroke-width="1.2"/><path d="M5.5 3v2.5l1.5 1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`;
const iconDone = `<svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M1.5 6l3 3 5-5.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const iconEmptyCheck = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;
const iconEmptyList = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"></rect><line x1="8" y1="9" x2="16" y2="9"></line><line x1="8" y1="13" x2="14" y2="13"></line></svg>`;

function updateDesktopHeader() {
  if (!desktopViewTitle) return;
  const titles = {
    active: 'Активные <span>задачи</span>',
    all: 'Все <span>задачи</span>',
    done: 'Выполненные <span>задачи</span>'
  };
  desktopViewTitle.innerHTML = titles[activeFilter] || titles.active;

  if (desktopActiveTagBar && desktopActiveTagPill) {
    const activeTag = activeTagFilter ? tags.find(t => t.id === activeTagFilter) : null;
    if (activeTag) {
      desktopActiveTagPill.textContent = `${activeTag.emoji || ""} ${activeTag.name}`.trim();
      desktopActiveTagPill.style.background = activeTag.color;
      desktopActiveTagBar.classList.remove("hidden");
    } else {
      desktopActiveTagBar.classList.add("hidden");
    }
  }
}

function render() {
  let visible = todos.filter(t => activeFilter === "all" ? true : activeFilter === "done" ? t.done : !t.done);
  if (activeTagFilter) visible = visible.filter(t => t.tag_id === activeTagFilter);

  const total = todos.length;
  const done = todos.filter(t => t.done).length;
  const left = total - done;

  statTotal.textContent = total;
  statDone.textContent = done;
  statLeft.textContent = left;

  if (sidebarCountAll) sidebarCountAll.textContent = total;
  if (sidebarCountDone) sidebarCountDone.textContent = done;
  if (sidebarCountActive) sidebarCountActive.textContent = left;

  updateDesktopHeader();

  clearBtn.disabled = done === 0;
  footerMsg.textContent = total ? `${done} из ${total} выполнено` : "";

  list.innerHTML = "";

  if (visible.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    let icon = iconEmptyList;
    let title = "Список пуст";
    let sub = "Добавьте первую задачу выше";

    if (activeTagFilter) {
      title = "По этому тегу задач нет";
      sub = "Выберите другой тег или сбросьте фильтр";
    } else if (activeFilter === "done") {
      title = "Нет выполненных задач";
      sub = "Завершённые дела появятся здесь";
    } else if (activeFilter === "active" && total > 0) {
      icon = iconEmptyCheck;
      title = "Все задачи выполнены";
      sub = "Можно отдохнуть или запланировать что-то новое";
    }

    li.innerHTML = `
      <div class="empty-icon-wrap">${icon}</div>
      <span>${title}</span>
      <span class="empty-sub">${sub}</span>
    `;
    list.appendChild(li);
    return;
  }

  const shown = visible.slice(0, visibleCount);
  shown.forEach(t => list.appendChild(createItem(t)));

  const remaining = visible.length - shown.length;
  if (remaining > 0) {
    const loadMore = document.createElement("li");
    loadMore.className = "load-more-item";
    const next = Math.min(remaining, 5);
    loadMore.innerHTML = `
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
    loadMore.querySelector(".load-more-btn").addEventListener("click", () => {
      visibleCount += 5;
      render();
    });
    loadMore.querySelector(".show-all-btn").addEventListener("click", () => {
      visibleCount = visible.length;
      render();
    });
    list.appendChild(loadMore);
  }
}

function createItem(todo) {
  const li = document.createElement("li");
  li.className = "todo-item" + (todo.done ? " done" : "");
  li.dataset.id = todo.id;

  const tag = todo.tag_id ? tags.find(t => t.id === todo.tag_id) : null;
  const tagHtml = tag
    ? `<span class="tag-pill item-tag-pill" data-todo-id="${todo.id}" style="background:${tag.color};cursor:pointer">${tag.emoji || ""} ${escapeHtml(tag.name)}</span>`
    : `<button class="add-tag-to-item" data-todo-id="${todo.id}" type="button">+ тег</button>`;

  const doneDateHtml = todo.done_at ? `<span class="todo-date date-done">${iconDone} Выполнено: ${formatDate(todo.done_at)}</span>` : "";

  li.innerHTML = `
    <button class="check-btn" title="Отметить выполненным" type="button">
      <svg width="11" height="9" viewBox="0 0 11 9" fill="none"><path d="M1 4l3.5 3.5L10 1" stroke="#0f0e17" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <div class="todo-body">
      <span class="todo-text">${escapeHtml(todo.text)}</span>
      <div class="todo-bottom-row">
        ${tagHtml}
        <div class="todo-dates">
          <span class="todo-date">${iconCreated} Создано: ${formatDate(todo.created_at)}</span>
          ${doneDateHtml}
        </div>
      </div>
    </div>
    <button class="del-btn" title="Удалить" type="button">
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none"><path d="M2 2l11 11M13 2L2 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
    </button>
  `;

  li.querySelector(".check-btn").addEventListener("click", () => toggleDone(todo));
  li.querySelector(".del-btn").addEventListener("click", () => deleteItem(li, todo.id));

  const tagTrigger = li.querySelector(".item-tag-pill, .add-tag-to-item");
  if (tagTrigger) {
    tagTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      openItemTagPicker(todo, tagTrigger);
    });
  }

  return li;
}

async function updateTodoTag(todoId, tagId) {
  todos = todos.map(t => t.id === todoId ? { ...t, tag_id: tagId } : t);
  if (isGuest) {
    renderTagFilters();
    render();
  }
  await DataStore.updateTodo(todoId, { tag_id: tagId }, isGuest, todos, currentUser?.uid);
}

function openItemTagPicker(todo, anchor) {
  document.querySelectorAll(".item-tag-dropdown").forEach(d => d.remove());

  const dropdown = document.createElement("div");
  dropdown.className = "item-tag-dropdown";

  if (tags.length === 0) {
    dropdown.innerHTML = `<span style="font-size:.75rem;color:var(--muted);padding:4px 8px;">Сначала создайте теги в Настройках</span>`;
  } else {
    dropdown.innerHTML = `
      <button class="tag-pill-pick no-tag" data-pick="null" type="button">✕ Без тега</button>
      ${tags.map(t => `
        <button class="tag-pill-pick ${todo.tag_id === t.id ? "selected" : ""}"
          data-pick="${t.id}"
          style="background:${t.color}"
          type="button"
        >${t.emoji || ""} ${escapeHtml(t.name)}</button>
      `).join("")}
    `;
  }

  anchor.parentElement.appendChild(dropdown);

  dropdown.querySelectorAll(".tag-pill-pick").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const val = btn.dataset.pick;
      await updateTodoTag(todo.id, val === "null" ? null : val);
      dropdown.remove();
    });
  });

  setTimeout(() => {
    const close = () => dropdown.remove();
    document.addEventListener("click", close, { once: true });
  }, 0);
}

async function addTodo() {
  const text = input.value.trim();
  if (!text) {
    input.classList.add("error");
    input.focus();
    setTimeout(() => input.classList.remove("error"), 600);
    return;
  }
  input.value = "";
  if (activeFilter === "done") {
    activeFilter = "active";
    updateFilterUI();
  }
  await insertTodo(text);
  input.focus();
}

async function toggleDone(todo) {
  const nowDone = !todo.done;
  const doneAt = nowDone ? new Date().toISOString() : null;
  todos = todos.map(t => t.id === todo.id ? { ...t, done: nowDone, done_at: doneAt } : t);
  if (isGuest) {
    renderTagFilters();
    render();
  }
  await DataStore.updateTodo(todo.id, { done: nowDone, done_at: doneAt }, isGuest, todos, currentUser?.uid);
}

async function deleteItem(li, id) {
  li.classList.add("removing");
  li.addEventListener("animationend", async () => {
    todos = todos.filter(t => t.id !== id);
    if (isGuest) {
      renderTagFilters();
      render();
    }
    await DataStore.removeTodo(id, isGuest, todos, currentUser?.uid);
  }, { once: true });
}

async function clearDone() {
  const doneIds = todos.filter(t => t.done).map(t => t.id);
  todos = todos.filter(t => !t.done);
  if (isGuest) {
    renderTagFilters();
    render();
  }
  await DataStore.clearCompletedTodos(doneIds, isGuest, todos, currentUser?.uid);
}

function updateFilterUI() {
  filterBtns.forEach(b => {
    const isDesktopSidebarBtn = b.classList.contains("sidebar-item");
    const shouldBeActive = b.dataset.filter === activeFilter && (!isDesktopSidebarBtn || activePage === "tasks");
    b.classList.toggle("active", shouldBeActive);
  });
}

filterBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    activeFilter = btn.dataset.filter;
    visibleCount = 10;
    if (activePage !== "tasks") {
      showPage("tasks");
    } else {
      updateFilterUI();
    }
    render();
  });
});

document.getElementById("clear-tag-filter-btn")?.addEventListener("click", () => {
  activeTagFilter = null;
  renderTagFilters();
  render();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeResetPasswordModal();
    closeProfilePopover();
    document.getElementById("changelog-modal")?.classList.add("hidden");
    pwaManageModal?.classList.add("hidden");
    return;
  }
  if (
    e.key === "Enter" &&
    !authScreen.classList.contains("hidden") &&
    resetPasswordModal?.classList.contains("hidden") &&
    guestWarningModal?.classList.contains("hidden")
  ) {
    authSubmit.click();
  }
});
addBtn.addEventListener("click", addTodo);
input.addEventListener("keydown", (e) => { if (e.key === "Enter") addTodo(); });
clearBtn.addEventListener("click", clearDone);

// ==========================================
// 8. УПРАВЛЕНИЕ ТЕГАМИ (ПК САЙДБАР + МОБИЛЬНЫЕ ЧИПЫ)
// ==========================================
async function loadTags() {
  tags = await DataStore.fetchTags(isGuest, currentUser?.uid);
  renderTagFilters();
  renderTagsList();
}

function toggleTagFilter(tagId) {
  activeTagFilter = activeTagFilter === tagId ? null : tagId;
  visibleCount = 10;
  if (activePage !== "tasks") {
    showPage("tasks");
  }
  renderTagFilters();
  render();
}

function renderTagFilters() {
  // 1) Мобильная лента тегов
  const mobileContainer = document.getElementById("tag-filters");
  if (mobileContainer) {
    if (!tags.length) {
      mobileContainer.innerHTML = "";
    } else {
      mobileContainer.innerHTML = tags.map(t => `
        <button class="tag-filter-btn ${activeTagFilter === t.id ? "active" : ""}"
          data-tag-id="${t.id}"
          style="background:${t.color}"
          type="button"
        >${t.emoji || ""} ${escapeHtml(t.name)}</button>
      `).join("");

      mobileContainer.querySelectorAll(".tag-filter-btn").forEach(btn => {
        btn.addEventListener("click", () => toggleTagFilter(btn.dataset.tagId));
      });
    }
  }

  // 2) Десктопный сайдбар тегов со счётчиками
  const sidebarContainer = document.getElementById("sidebar-tags-list");
  if (sidebarContainer) {
    if (!tags.length) {
      sidebarContainer.innerHTML = '<p class="sidebar-tags-empty">Нажмите +, чтобы создать тег</p>';
    } else {
      sidebarContainer.innerHTML = tags.map(t => {
        const count = todos.filter(item => item.tag_id === t.id && !item.done).length;
        const label = `${t.emoji ? t.emoji + " " : ""}${t.name}`;
        return `
          <button class="sidebar-item sidebar-tag-btn ${activeTagFilter === t.id && activePage === "tasks" ? "active" : ""}"
            data-tag-id="${t.id}"
            title="${escapeHtml(label)} (${count})"
            type="button"
          >
            <span class="sidebar-item-left">
              <span class="sidebar-tag-dot" style="background:${t.color}"></span>
              <span class="sidebar-label">${escapeHtml(label)}</span>
            </span>
            <span class="sidebar-badge">${count}</span>
          </button>
        `;
      }).join("");

      sidebarContainer.querySelectorAll(".sidebar-tag-btn").forEach(btn => {
        btn.addEventListener("click", () => toggleTagFilter(btn.dataset.tagId));
      });
    }
  }
}

function renderTagsList() {
  const container = document.getElementById("tags-list");
  if (!tags.length) {
    container.innerHTML = '<p class="tags-empty">Тегов пока нет — добавьте первый, чтобы группировать задачи.</p>';
    return;
  }
  container.innerHTML = tags.map(t => `
    <div class="tag-list-item">
      <div class="tag-list-pill">
        <span class="tag-list-dot" style="background:${t.color}"></span>
        ${t.emoji || ""} ${escapeHtml(t.name)}
      </div>
      <div class="tag-list-actions">
        <button class="tag-action-btn" data-edit="${t.id}" title="Редактировать" type="button">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M9.5 2.5l2 2L4 12H2v-2L9.5 2.5z" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        <button class="tag-action-btn delete" data-delete="${t.id}" title="Удалить" type="button">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </div>
  `).join("");

  container.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => openTagModal(btn.dataset.edit));
  });
  container.querySelectorAll("[data-delete]").forEach(btn => {
    btn.addEventListener("click", () => deleteTag(btn.dataset.delete));
  });
}

function renderTagPicker() {
  const dropdown = document.getElementById("tag-picker-dropdown");
  if (!tags.length) {
    dropdown.innerHTML = `<span style="font-size:.8rem;color:var(--muted);padding:4px 8px;">Тегов пока нет. Создайте их в Настройках или через «+» в боковой панели!</span>`;
    return;
  }
  dropdown.innerHTML = `
    <button class="tag-pill-pick no-tag" data-pick="null" type="button">✕ Без тега</button>
    ${tags.map(t => `
      <button class="tag-pill-pick ${selectedTagId === t.id ? "selected" : ""}"
        data-pick="${t.id}"
        style="background:${t.color}"
        type="button"
      >${t.emoji || ""} ${escapeHtml(t.name)}</button>
    `).join("")}
  `;
  dropdown.querySelectorAll(".tag-pill-pick").forEach(btn => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.pick;
      selectedTagId = val === "null" ? null : val;
      updateTagPickBtn();
      dropdown.classList.add("hidden");
    });
  });
}

function updateTagPickBtn() {
  const btn = document.getElementById("tag-pick-btn");
  const label = document.getElementById("tag-pick-label");
  if (selectedTagId) {
    const tag = tags.find(t => t.id === selectedTagId);
    if (tag) {
      label.textContent = `${tag.emoji || ""} ${tag.name}`.trim();
      btn.style.setProperty("--tag-color", tag.color);
      btn.classList.add("has-tag");
      return;
    }
  }
  label.textContent = "Тег";
  btn.classList.remove("has-tag");
  btn.style.removeProperty("--tag-color");
}

document.getElementById("tag-pick-btn").addEventListener("click", () => {
  const dropdown = document.getElementById("tag-picker-dropdown");
  if (dropdown.classList.contains("hidden")) {
    renderTagPicker();
    dropdown.classList.remove("hidden");
  } else {
    dropdown.classList.add("hidden");
  }
});

document.addEventListener("click", e => {
  const dropdown = document.getElementById("tag-picker-dropdown");
  const pickBtn = document.getElementById("tag-pick-btn");
  if (!dropdown.contains(e.target) && e.target !== pickBtn && !pickBtn.contains(e.target)) {
    dropdown.classList.add("hidden");
  }
});

function openTagModal(editId = null) {
  editingTagId = editId;
  selectedColor = "#4A90D9";
  const modal = document.getElementById("tag-modal");
  document.getElementById("tag-modal-title").textContent = editId ? "Редактировать тег" : "Новый тег";
  if (editId) {
    const tag = tags.find(t => t.id === editId);
    if (tag) {
      document.getElementById("tag-name-input").value = tag.name;
      document.getElementById("tag-emoji-input").value = tag.emoji || "";
      selectedColor = tag.color;
    }
  } else {
    document.getElementById("tag-name-input").value = "";
    document.getElementById("tag-emoji-input").value = "";
  }
  updateColorOptions();
  updateTagPreview();
  modal.classList.remove("hidden");
}

function updateColorOptions() {
  document.querySelectorAll(".color-opt").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.color === selectedColor);
  });
}

function updateTagPreview() {
  const name = document.getElementById("tag-name-input").value || "Название";
  const emoji = document.getElementById("tag-emoji-input").value || "";
  const pill = document.getElementById("tag-preview-pill");
  pill.textContent = `${emoji} ${name}`.trim();
  pill.style.background = selectedColor;
}

document.getElementById("tag-name-input").addEventListener("input", updateTagPreview);
document.getElementById("tag-emoji-input").addEventListener("input", updateTagPreview);

document.getElementById("color-options").addEventListener("click", e => {
  const btn = e.target.closest(".color-opt");
  if (!btn) return;
  selectedColor = btn.dataset.color;
  updateColorOptions();
  updateTagPreview();
});

document.getElementById("add-tag-btn").addEventListener("click", () => openTagModal());
document.getElementById("sidebar-add-tag-btn")?.addEventListener("click", () => openTagModal());

document.getElementById("tag-save-btn").addEventListener("click", async () => {
  const name = document.getElementById("tag-name-input").value.trim();
  if (!name) return;
  const emoji = document.getElementById("tag-emoji-input").value.trim();

  await DataStore.saveTag({ name, color: selectedColor, emoji }, editingTagId, isGuest, currentUser?.uid);
  if (isGuest) {
    await loadTags();
    render();
  }
  document.getElementById("tag-modal").classList.add("hidden");
});

document.getElementById("tag-cancel-btn").addEventListener("click", () => {
  document.getElementById("tag-modal").classList.add("hidden");
});

async function deleteTag(id) {
  if (selectedTagId === id) {
    selectedTagId = null;
    updateTagPickBtn();
  }
  if (activeTagFilter === id) {
    activeTagFilter = null;
  }
  await DataStore.removeTag(id, isGuest, currentUser?.uid);
  if (isGuest) {
    todos = todos.map(t => t.tag_id === id ? { ...t, tag_id: null } : t);
    await loadTags();
    render();
  }
}

// ==========================================
// 9. АНИМАЦИЯ ПЛЕЙСХОЛДЕРА И SERVICE WORKER
// ==========================================
const hints = [
  "Заварить кофе...",
  "Выключить плиту перед уходом...",
  "Прочитать 5 страниц...",
  "Позвонить маме...",
  "Выпить стакан воды...",
  "Сделать зарядку...",
  "Проверить почту...",
  "Купить продукты...",
];

let hintIndex = 0;
function animatePlaceholder() {
  const el = document.getElementById("todo-input");
  if (!el) return;
  const text = hints[hintIndex];
  hintIndex = (hintIndex + 1) % hints.length;

  let i = 0;
  el.placeholder = "";

  const typeInterval = setInterval(() => {
    el.placeholder = text.slice(0, i + 1);
    i++;
    if (i >= text.length) {
      clearInterval(typeInterval);
      setTimeout(() => {
        const eraseInterval = setInterval(() => {
          el.placeholder = text.slice(0, i - 1);
          i--;
          if (i <= 0) {
            clearInterval(eraseInterval);
            setTimeout(animatePlaceholder, 500);
          }
        }, 60);
      }, 2000);
    }
  }, 80);
}
animatePlaceholder();

// ==========================================
// 10. УМНОЕ АВТООБНОВЛЕНИЕ PWA И «ЧТО НОВОГО» (UpdateManager)
// ==========================================
const UpdateManager = {
  FALLBACK_VERSION: "1.3.0",
  FALLBACK_CHANGELOG: [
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

  openChangelogModal() {
    this.renderChangelog();
    this.els.changelogModal?.classList.remove("hidden");
  },

  closeChangelogModal() {
    this.els.changelogModal?.classList.add("hidden");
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
