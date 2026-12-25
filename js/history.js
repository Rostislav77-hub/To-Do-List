// ==========================================
// МОДУЛЬ НАВИГАЦИИ И БОКОВЫХ КНОПОК МЫШИ (HistoryManager)
// Независим от конкретных экранов: работает со снимками состояния через History API
// Поддерживает Mouse4/Mouse5 на ПК и нативный свайп «Назад» в PWA
// ==========================================
window.HistoryManager = (() => {
  let ctx = null;
  let started = false;
  let restoring = false;
  let ignoreNextPop = false;
  let seq = 0;
  let lastSnapshot = null;
  let lastSerialized = "";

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
    return clone(ctx.captureState());
  }

  function isAppReady() {
    if (!ctx) return false;
    if (typeof ctx.isReady === "function") return Boolean(ctx.isReady());
    return true;
  }

  function start() {
    if (!ctx || !isAppReady()) return;
    const snap = safeCapture();
    if (!snap) return;

    lastSnapshot = snap;
    lastSerialized = serialize(snap);

    if (started) {
      // Обновляем текущую запись без создания дубля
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
    started = false;
    restoring = false;
    ignoreNextPop = false;
    lastSnapshot = null;
    lastSerialized = "";
  }

  function push() {
    if (!started || restoring || !isAppReady()) return;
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
      try {
        window.history.back();
      } catch {
        ignoreNextPop = false;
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
      ignoreNextPop = false;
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
        ctx?.applyState?.(targetSnap);
      } finally {
        restoring = false;
      }
    }
  }

  function init(context) {
    ctx = context;
    window.addEventListener("popstate", onPopState);
  }

  function isRestoring() {
    return restoring;
  }

  return {
    init,
    start,
    reset,
    push,
    replace,
    notifyModalClosed,
    isRestoring
  };
})();
