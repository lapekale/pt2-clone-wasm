// Service worker for pt2-clone-wasm. Self-contained: everything it needs
// lives in www/ (the repo syncs www/ alone to the server), so the shared
// music-tools sw-common.js behaviour is inlined here instead of imported.
//
// Bump PWA_CACHE_NAME when a cached file changes, so old caches are
// removed and the installed app picks up the new build.
//
// No install button or prompt is wired in the UI: the browser (or iOS
// "Add to Home Screen") offers installation from the manifest on its own.
const PWA_CACHE_NAME = 'pt2-clone-v102';
const PWA_URLS_TO_CACHE = [
  './',
  './pt2-clone.html',
  './pt2-clone.js',
  './pt2-clone.wasm',
  './pt2-clone.data',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './files.html',
  './scales.js',
  './drive.js',
  './large-archives.js',
  './loop-fit.js',
  './pt2-api.js',
  './pt2-touch-keyboard.js',
  './index.html'
];
const PWA_FALLBACK_URL = './pt2-clone.html';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(PWA_CACHE_NAME)
      .then(cache => cache.addAll(PWA_URLS_TO_CACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.filter(name => name !== PWA_CACHE_NAME)
          .map(name => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith(self.location.origin)) return;
  if (new URL(event.request.url).pathname.endsWith('/build-version.json')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }

  const isNavigation = event.request.mode === 'navigate';
  const acceptsHtml = event.request.headers.get('accept')?.includes('text/html');

  const requestPath = new URL(event.request.url).pathname;
  const isAppAsset = /\/pt2-clone\.(js|wasm|data)$/.test(requestPath);
  const isFilesPage = /\/files\.html$/.test(requestPath);

  if (isNavigation || acceptsHtml || isAppAsset) {
    event.respondWith(
      fetch(event.request, { cache: 'reload' })
        .then(response => {
          if (response.status === 200) {
            const responseClone = response.clone();
            caches.open(PWA_CACHE_NAME).then(cache => cache.put(event.request, responseClone));
          }
          return response;
        })
        .catch(() => caches.match(event.request, {ignoreSearch:true}).then(cached => {
          if (cached) return cached;
          // Never put the tracker inside the file manager iframe.
          return isFilesPage ? Response.error() : caches.match(PWA_FALLBACK_URL);
        }))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request)
      .then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (response.status === 200) {
            const responseClone = response.clone();
            caches.open(PWA_CACHE_NAME).then(cache => cache.put(event.request, responseClone));
          }
          return response;
        });
      })
      .catch(() => Response.error())
  );
});
