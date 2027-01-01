// ==========================================
// МОДУЛЬ НАВИГАЦИИ И БОКОВЫХ КНОПОК МЫШИ (HistoryManager — v1.10.1)
// Авто-адаптивная история на базе History API с реестром провайдеров.
// Любой новый модуль регистрирует capture/apply один раз и автоматически
// работает с Mouse4/Mouse5 на ПК и нативным свайпом «Назад» в PWA.
// ==========================================
window.HistoryManager = (() => {
  let ctx = null;
  let initialized = false;
  let pendingStart = false;
  let started = false;
  let restoring = false;
  let ignoreNextPop = false;
  let pendingBackTimer = null;
  let seq = 0;
  let lastSnapshot = null;
  let lastSerialized = "";

  // Реестр подключаемых модулей: key -> { capture(baseSnap), apply(value, fullSnap) }
  const providers = new Map();

  function serialize(snap) {
    try {
      return JSON.stringify(snap);
    } catch {
      return "";
    }
  }

  function clone(snap) {
    try {
      return JSON.parse(JSON.stringify(snap));
    } catch {
      return snap;
    }
  }

  function safeCapture() {
    if (!ctx || typeof ctx.captureState !== "function") return null;
    const base = clone(ctx.captureState()) || {};
    if (providers.size > 0) {
      const ext = {};
      providers.forEach((prov, key) => {
        if (typeof prov.capture === "function") {
          try {
            const val = prov.capture(base);
            if (val !== undefined) ext[key] = clone(val);
          } catch {}
        }
      });
      base.__ext = ext;
    }
    return base;
  }

  function applyFullSnapshot(targetSnap) {
    // 1. Сначала применяем провайдеры (например, режим Доска/Месяц и месяц календаря)
    const ext = targetSnap?.__ext || {};
    providers.forEach((prov, key) => {
      if (typeof prov.apply === "function") {
        try {
          prov.apply(ext[key], targetSnap);
        } catch {}
      }
    });
    // 2. Затем восстанавливаем базовый экран и запускаем единый рендер
    ctx?.applyState?.(targetSnap);
  }

  function isAppReady() {
    if (!ctx) return false;
    if (typeof ctx.isReady === "function") return Boolean(ctx.isReady());
    return true;
  }

  function clearPendingBack() {
    ignoreNextPop = false;
    if (pendingBackTimer) {
      clearTimeout(pendingBackTimer);
      pendingBackTimer = null;
    }
  }

  function registerProvider(key, provider) {
    if (!key || !provider) return;
    providers.set(String(key), provider);
    if (started && !restoring) {
      replace();
    }
  }

  function start() {
    if (!ctx) {
      pendingStart = true;
      return;
    }
    if (!isAppReady()) return;
    pendingStart = false;
    const snap = safeCapture();
    if (!snap) return;

    lastSnapshot = snap;
    lastSerialized = serialize(snap);

    if (started) {
      try {
        window.history.replaceState({ __todoApp: true, seq: seq || 1, snapshot: snap }, "");
      } catch {}
      return;
    }

    started = true;
    seq = 1;

    try {
      // Защитная точка входа: не даёт случайному клику «Назад» увести из приложения/PWA
      window.history.replaceState({ __todoGuard: true, ts: Date.now() }, "");
      window.history.pushState({ __todoApp: true, seq, snapshot: snap }, "");
    } catch {
      // В редких песочницах History API может быть ограничен
    }
  }

  function reset() {
    pendingStart = false;
    started = false;
    restoring = false;
    clearPendingBack();
    lastSnapshot = null;
    lastSerialized = "";
  }

  function push() {
    if (!started || restoring || ignoreNextPop || !isAppReady()) return;
    const snap = safeCapture();
    if (!snap) return;

    const nextStr = serialize(snap);
    if (nextStr === lastSerialized) return;

    lastSnapshot = snap;
    lastSerialized = nextStr;
    seq += 1;

    try {
      window.history.pushState({ __todoApp: true, seq, snapshot: snap }, "");
    } catch {}
  }

  // Авто-синк: безопасно вызывается из render()/showPage() — сам фиксирует любое изменение маршрута
  function sync() {
    push();
  }

  function replace() {
    if (!started || restoring || !isAppReady()) return;
    const snap = safeCapture();
    if (!snap) return;

    lastSnapshot = snap;
    lastSerialized = serialize(snap);

    try {
      window.history.replaceState({ __todoApp: true, seq: seq || 1, snapshot: snap }, "");
    } catch {}
  }

  // Вызывается, когда модалка закрыта вручную (×, клик мимо, Esc), чтобы не оставлять дубль в истории
  function notifyModalClosed() {
    if (!started || restoring || !isAppReady()) return;

    const currentHistorySnap = window.history.state?.__todoApp
      ? window.history.state.snapshot
      : lastSnapshot;

    if (currentHistorySnap && currentHistorySnap.modal) {
      const snap = safeCapture();
      if (snap) {
        lastSnapshot = snap;
        lastSerialized = serialize(snap);
      }
      ignoreNextPop = true;
      if (pendingBackTimer) clearTimeout(pendingBackTimer);
      pendingBackTimer = setTimeout(() => {
        ignoreNextPop = false;
        pendingBackTimer = null;
      }, 180);

      try {
        window.history.back();
      } catch {
        clearPendingBack();
      }
    } else {
      replace();
    }
  }

  function onPopState(event) {
    if (!started || !isAppReady()) return;

    const st = event.state;

    // Если это программный откат после ручного закрытия модалки — просто синхронизируем указатель
    if (ignoreNextPop) {
      clearPendingBack();
      if (st && st.__todoApp && st.snapshot) {
        lastSnapshot = clone(st.snapshot);
        lastSerialized = serialize(lastSnapshot);
        seq = st.seq || seq;
      } else if (st && st.__todoGuard) {
        const snap = safeCapture() || lastSnapshot;
        if (snap) {
          lastSnapshot = snap;
          lastSerialized = serialize(snap);
          try {
            window.history.pushState({ __todoApp: true, seq: ++seq, snapshot: snap }, "");
          } catch {}
        }
      }
      return;
    }

    // Упёрлись в начало истории — возвращаемся в приложение, не выходим в браузер
    if (!st || st.__todoGuard) {
      const snap = lastSnapshot || safeCapture();
      if (snap) {
        lastSnapshot = snap;
        lastSerialized = serialize(snap);
        try {
          window.history.pushState({ __todoApp: true, seq: ++seq, snapshot: snap }, "");
        } catch {}
      }
      return;
    }

    if (st.__todoApp && st.snapshot) {
      const targetSnap = clone(st.snapshot);
      lastSnapshot = targetSnap;
      lastSerialized = serialize(targetSnap);
      seq = st.seq || seq;

      restoring = true;
      try {
        applyFullSnapshot(targetSnap);
      } finally {
        restoring = false;
      }
    }
  }

  function init(context) {
    ctx = context;
    if (!initialized) {
      initialized = true;
      window.addEventListener("popstate", onPopState);
    }
    if (pendingStart && !started) {
      start();
    }
  }

  function isRestoring() {
    return restoring;
  }

  return {
    init,
    registerProvider,
    start,
    reset,
    push,
    sync,
    replace,
    notifyModalClosed,
    isRestoring
  };
})();
