/* Service worker: instant offline-first launch that never serves a mix of old and new files.
 * Each deploy is one versioned cache. Install downloads every file below and fails as a whole if any file fails,
 * so the previous version keeps serving. Requests are answered from the current cache only (cache-first);
 * a new deploy = a new CACHE name -> new worker installs -> activates -> old caches are deleted.
 * Bump CACHE whenever any app file changes (CI checks this: npm run check-sw).
 * Every file listed in data/index.json must also be listed in DATA below (also checked by npm run check-sw). */
const CACHE = 'morning-workout-v12';
const SHELL = ['index.html', 'app.css', 'figure.css', 'figure.js', 'animations.js', 'illus.js', 'face.js', 'catalog.js', 'core.js', 'studio.js', 'app.js',
  'manifest.webmanifest', 'fonts/PlusJakartaSans-Variable.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon-180.png'];
const DATA = ['data/index.json', 'data/exercises/core.json', 'data/workouts/morning-routine.json', 'data/workouts/starter.json',
  'data/plans/morning-12-week.json', 'data/plans/beginner-30-day.json', 'data/exercises/face-and-neck.json',
  'data/workouts/face-and-neck.json', 'data/plans/face-and-posture.json',
  'data/schema/fitness.schema.json', 'data/AI_INSTRUCTIONS.md'];
const FILES = SHELL.concat(DATA);
const SCOPE = new URL('./', self.location).href;
const INDEX = new URL('index.html', SCOPE).href;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Fetch everything first, then store: a single failure (network error or non-2xx) rejects install, nothing half-written is used.
    const responses = await Promise.all(FILES.map(async f => {
      const url = new URL(f, SCOPE).href;
      const res = await fetch(url, { cache: 'reload' });
      if (!res.ok) throw new Error('precache ' + f + ' -> HTTP ' + res.status);
      return [url, res];
    }));
    await Promise.all(responses.map(([url, res]) => cache.put(url, res)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

// './' and './index.html' (with or without a query string) share one cache entry.
function cacheKey(req) {
  const url = new URL(req.url);
  url.search = ''; url.hash = '';
  return url.href === SCOPE ? INDEX : url.href;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.href.startsWith(SCOPE)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(cacheKey(req));
    if (hit) return hit;
    // Not precached (e.g. a file added without listing it here): go to the network, keep a copy only if it succeeded.
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') await cache.put(cacheKey(req), res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') {
        const shell = await cache.match(INDEX);
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
