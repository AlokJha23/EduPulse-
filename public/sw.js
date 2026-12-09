const CACHE_NAME = 'academiq-glass-v9';
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/logo.png',
  '/social-preview.jpg',
  '/social-teachers.jpg',
  '/social-students.jpg',
  '/social-tests.jpg',
  '/social-notes.jpg',
  '/social-community.jpg',
  '/robots.txt',
  '/sitemap.xml',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

async function getCachedShell() {
  return (await caches.match('/index.html')) || (await caches.match('/'));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin GET requests over http(s)
  if (request.method !== 'GET' || !url.protocol.startsWith('http') || url.origin !== self.location.origin) {
    return;
  }

  // NEVER intercept API requests or Google verification files
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/google')
  ) {
    return;
  }

  // Navigation requests (HTML SPA): Network-first, cache fallback when offline or host unpublished (403/404/5xx)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const copy = networkResponse.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => Promise.all([cache.put('/index.html', copy.clone()), cache.put('/', copy)]))
              .catch(() => {});
            return networkResponse;
          }
          const cached = await getCachedShell();
          return cached || networkResponse;
        })
        .catch(async () => {
          const cached = await getCachedShell();
          return (
            cached ||
            new Response('Offline - Please reconnect and refresh.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // Static assets: Network-first with cache fallback when offline or host unpublished (403/404/5xx)
  event.respondWith(
    fetch(request)
      .then(async (networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          return networkResponse;
        }
        const cached = await caches.match(request);
        return cached || networkResponse;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        return (
          cached ||
          new Response('', {
            status: 504,
            statusText: 'Offline',
          })
        );
      })
  );
});
