const CACHE = 'todo-v1.11.0';
const IS_LOCAL_DEV =
  self.location.hostname === 'localhost' ||
  self.location.hostname === '127.0.0.1' ||
  self.location.hostname.startsWith('192.168.') ||
  self.location.hostname.endsWith('.local');
const APP_SHELL = [
  './',
  './index.html',
  './styles/base.css',
  './styles/desktop.css',
  './styles/mobile.css',
  './js/history.js',
  './js/hotkeys.js',
  './js/dates.js',
  './js/priorities.js',
  './js/tags.js',
  './js/filters.js',
  './js/tag-ui.js',
  './js/tasks.js',
  './js/task-modal.js',
  './js/board.js',
  './js/calendar.js',
  './script.js',
  './firebase.js',
  './manifest.json'
];
const STATIC_ASSETS = [
  './icons/icon-192.png',
  './icons/icon-512.png'
];

async function prefetchAppShell() {
  const cache = await caches.open(CACHE);
  await Promise.all(
    APP_SHELL.map(async (path) => {
      try {
        const res = await fetch(path, { cache: 'no-cache', credentials: 'same-origin' });
        if (res && res.ok) {
          await cache.put(path, res.clone());
        }
      } catch (_) {
        // Игнорируем ошибку отдельного файла при нестабильной сети
      }
    })
  );
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([...APP_SHELL, ...STATIC_ASSETS]))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (e) => {
  if (!e.data) return;

  if (e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (e.data.type === 'PREFETCH_UPDATE') {
    const task = prefetchAppShell().then(() => {
      if (e.ports && e.ports[0]) {
        e.ports[0].postMessage({ ok: true });
      }
    });
    e.waitUntil(task);
  }
});

async function networkFirstWithTimeout(request, isNavigate, timeoutMs = 4000) {
  const cache = await caches.open(CACHE);

  const networkPromise = fetch(request.url, {
    cache: 'no-cache',
    credentials: 'same-origin'
  }).then((res) => {
    if (res && res.ok) {
      cache.put(request, res.clone());
      if (isNavigate) {
        cache.put('./index.html', res.clone());
      }
    }
    return res;
  });

  const cached = (await cache.match(request)) || (isNavigate ? await cache.match('./index.html') : null);

  if (!cached) {
    return networkPromise;
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(cached);
      }
    }, timeoutMs);

    networkPromise
      .then((res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(cached);
        }
      });
  });
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  const url = new URL(e.request.url);

  // Не кэшируем сторонние запросы (Firebase Auth / Firestore / шрифты)
  if (url.origin !== self.location.origin) {
    return;
  }

  // В локальной разработке (localhost / 127.0.0.1 / LAN 192.168.*) не держим кэш SW,
  // чтобы правки подхватывались сразу по обычному F5 без накрутки версии кэша
  if (IS_LOCAL_DEV) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }));
    return;
  }

  // version.json всегда запрашиваем напрямую с сервера без кэша SW
  if (url.pathname.endsWith('/version.json') || url.pathname === '/version.json') {
    e.respondWith(fetch(e.request.url, { cache: 'no-store' }));
    return;
  }

  // Иконки и картинки — Cache-First
  if (/\.(png|jpg|jpeg|webp|ico|svg)$/i.test(url.pathname)) {
    e.respondWith(
      caches.match(e.request).then((cached) => {
        if (cached) return cached;
        return fetch(e.request).then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, clone));
          }
          return res;
        });
      })
    );
    return;
  }

  // HTML, CSS, JS, manifest — Network-First с быстрым фолбэком в кэш при офлайне
  const isNavigate = e.request.mode === 'navigate' || url.pathname.endsWith('.html');
  e.respondWith(networkFirstWithTimeout(e.request, isNavigate));
});
