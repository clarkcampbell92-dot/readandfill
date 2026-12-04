/* ==========================================================================
   Read & Fill — Offline-Capable Service Worker (PWA)
   - Allowlists only app-shell files for caching (user PDFs never touch cache).
   - Network-first for HTML/CSS/JS so updates ship immediately when online,
     falling back seamlessly to cache when offline / Airplane Mode.
   - Cache-first for vendored libraries & icons.
   ========================================================================== */

const CACHE_NAME = 'readandfill-offline-v16';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './fill-non-fillable-pdf',
  './accessible-pdf-reader',
  './private-pdf-filler',
  './dyslexia-pdf-reader',
  './icons/logo-rf-192.png',
  './icons/logo-rf-512.png',
  './vendor/pdf.worker.min.js',
  './vendor/pdf.min.js',
  './vendor/pdf-lib.min.js',
  './js/theme-init.js',
  './js/config.js',
  './js/ocr-engine.js',
  './js/pdf-analyzer.js',
  './js/pdf-writer.js',
  './js/demo-pdfs.js',
  './js/app.js'
];

const ALLOWED_PATHS = new Set([
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.webmanifest',
  '/fill-non-fillable-pdf',
  '/fill-non-fillable-pdf.html',
  '/accessible-pdf-reader',
  '/accessible-pdf-reader.html',
  '/private-pdf-filler',
  '/private-pdf-filler.html',
  '/dyslexia-pdf-reader',
  '/dyslexia-pdf-reader.html',
  '/icons/logo-rf-192.png',
  '/icons/logo-rf-512.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/vendor/pdf.worker.min.js',
  '/vendor/pdf.min.js',
  '/vendor/pdf-lib.min.js',
  '/vendor/ocr/tesseract.min.js',
  '/vendor/ocr/worker.min.js',
  '/vendor/ocr/tesseract-core-lstm.wasm.js',
  '/vendor/ocr/tesseract-core-simd-lstm.wasm.js',
  '/vendor/ocr/eng.traineddata.gz',
  '/js/theme-init.js',
  '/js/config.js',
  '/js/ocr-engine.js',
  '/js/pdf-analyzer.js',
  '/js/pdf-writer.js',
  '/js/demo-pdfs.js',
  '/js/app.js'
]);

const SCOPE_BASE = (() => {
  try {
    return new URL(self.registration.scope).pathname.replace(/\/$/, '');
  } catch (_) {
    return '';
  }
})();

const EXACT_PATHS = new Set(
  [...ALLOWED_PATHS].map((p) => (p === '/' ? (SCOPE_BASE || '/') : SCOPE_BASE + p))
);

function isAllowedAsset(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (url.origin !== self.location.origin) return false;
  return EXACT_PATHS.has(url.pathname);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (!isAllowedAsset(url)) return;

  // Immutable vendored libraries & icons: cache-first with safe offline fallback
  if (url.pathname.includes('/vendor/') || url.pathname.includes('/icons/')) {
    const canonicalKey = url.origin + url.pathname;
    event.respondWith(
      caches.match(canonicalKey, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(canonicalKey, clone));
          }
          return response;
        }).catch(() => new Response('', { status: 503, statusText: 'Offline' }));
      })
    );
    return;
  }

  // App shell (HTML, CSS, JS, manifest): network-first with cache revalidation, falling back to cache when offline or 5xx
  const canonicalKey = url.origin + url.pathname;
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(canonicalKey, clone));
          return response;
        }
        if (response && response.status >= 500) {
          return caches.match(canonicalKey, { ignoreSearch: true }).then((cached) => cached || response);
        }
        return response;
      })
      .catch(() => caches.match(canonicalKey, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        if (event.request.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 503, statusText: 'Offline' });
      }))
  );
});
