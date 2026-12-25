// Trophy Room offline support.
// - The app itself (page, scripts, styles, fonts, icons) is kept so it opens with no signal.
// - Trophy data and guides: fresh copy when online, the saved copy when not (or when the signal is too slow).
// - A new version is picked up on the next start; the app shows "New version ready" when it notices one.

const APP = 'trophy-room-app-v1';
const DATA = 'trophy-room-data-v1';
const SCOPE = new URL(self.registration.scope);
const at = (path) => new URL(path, SCOPE).href;
const SLOW_MS = 4000;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(APP)
      .then((c) => c.addAll([at('./'), at('manifest.webmanifest'), at('icons/apple-touch-icon.png')]))
      .catch(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys() // Only this app's own: other apps in the same icon keep theirs here too.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('trophy-room-') && k !== APP && k !== DATA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
  // Save every guide and trophy list in the background, so games he has not opened yet also work offline.
  void saveAllData();
});

async function saveAllData() {
  try {
    const cache = await caches.open(DATA);
    const get = async (path) => {
      const res = await fetch(at(path), { cache: 'no-cache' });
      if (res.ok) await cache.put(at(path), res.clone());
      return res;
    };
    const index = await (await get('data/guides/index.json')).json();
    const titles = await (await get('data/psn/titles.json')).json();
    const paths = [
      ...index.guides.map((g) => `data/guides/${g.slug}.json`),
      ...titles.games.filter((g) => g.npCommunicationId).map((g) => `data/psn/${g.npCommunicationId}.json`),
    ];
    for (const p of paths) await get(p).catch(() => undefined);
  } catch {
    // No connection right now: the files are saved one by one as they are opened instead.
  }
}

const withoutQuery = (url) => url.origin + url.pathname;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  const path = url.pathname.slice(SCOPE.pathname.length);

  if (req.mode === 'navigate') event.respondWith(page(req));
  // The app checking for a new version: always ask the network.
  else if (path === '' || path === 'index.html') event.respondWith(fetch(req).catch(() => caches.match(at('./')).then((r) => r || Response.error())));
  else if (path.startsWith('assets/')) event.respondWith(keptFirst(req, APP));
  else if (path.startsWith('data/')) event.respondWith(freshFirst(req, withoutQuery(url)));
  else event.respondWith(keptFirst(req, APP));
});

// The page: fresh when online (so new versions arrive), the saved one when offline.
async function page(req) {
  const cache = await caches.open(APP);
  try {
    const res = await fetch(req);
    if (res.ok) {
      await cache.put(at('./'), res.clone());
      void dropOldScripts(cache, await res.clone().text());
    }
    return res;
  } catch {
    return (await cache.match(at('./'))) || Response.error();
  }
}

// Old app scripts and styles from earlier versions are removed once a new page is saved.
async function dropOldScripts(cache, html) {
  const used = new Set([...html.matchAll(/assets\/[^"']+/g)].map((m) => m[0]));
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname;
    const name = p.slice(p.indexOf('assets/'));
    if (p.includes('/assets/index-') && !used.has(name)) await cache.delete(req);
  }
}

// Files whose name changes with every version: the saved copy is always right.
async function keptFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

// Data: try the network, but use the saved copy if the network fails or takes too long.
async function freshFirst(req, key) {
  const cache = await caches.open(DATA);
  const network = fetch(req).then(async (res) => {
    if (res.ok) await cache.put(key, res.clone());
    return res;
  });
  network.catch(() => undefined); // Handled below; this only stops an "unhandled" warning when offline.
  const saved = await cache.match(key);
  if (!saved) return network;
  const slow = new Promise((resolve) => setTimeout(() => resolve(null), SLOW_MS));
  try {
    return (await Promise.race([network, slow])) || saved;
  } catch {
    return saved;
  }
}
