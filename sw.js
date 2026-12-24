const CACHE = 'todo-v20';
const STATIC = [
  '/To-Do-List/styles/base.css',
  '/To-Do-List/styles/desktop.css',
  '/To-Do-List/styles/mobile.css',
  '/To-Do-List/script.js',
  '/To-Do-List/firebase.js',
  '/To-Do-List/manifest.json',
  '/To-Do-List/icons/icon-192.png',
  '/To-Do-List/icons/icon-512.png'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(STATIC))
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Не кэшируем сторонние запросы (Firebase Auth / Firestore / CDN)
  if (url.origin !== self.location.origin) {
    return;
  }

  if (e.request.mode === 'navigate' || url.pathname.endsWith('.html')) {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then(r => r || fetch(e.request))
  );
});
