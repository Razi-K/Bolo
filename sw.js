// Bolo service worker: caches the app shell and content on install,
// then caches all audio in the background so lessons work fully offline.
const VERSION = '__BUILD_VERSION__';
const CORE = 'bolo-core-' + VERSION;
const AUDIO = 'bolo-audio';   // audio cache persists across versions (files are content-hashed)

async function manifestList() {
  const r = await fetch('precache.json', { cache: 'no-store' });
  return r.json();
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    let core = ['./', 'index.html'];
    try { core = (await manifestList()).core; } catch (e) { /* dev mode */ }
    const cache = await caches.open(CORE);
    await cache.addAll(core.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('bolo-core-') && key !== CORE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  if (url.pathname.endsWith('/precache.json')) return; // always network
  if (url.pathname.includes('/audio/') && url.pathname.endsWith('.mp3')) {
    event.respondWith((async () => {
      const cache = await caches.open(AUDIO);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (e) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }
  // App shell and content: cache first, fall back to network, then to index for navigations
  event.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && url.pathname.match(/\.(js|css|json|svg|png|html|webmanifest)$/)) {
        const cache = await caches.open(CORE);
        cache.put(req, res.clone());
      }
      return res;
    } catch (e) {
      if (req.mode === 'navigate') return caches.match('index.html');
      throw e;
    }
  })());
});

// Background audio download, triggered by the page
let caching = false;
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'cache-audio') event.waitUntil(cacheAudio(event.data.force));
});

async function broadcast(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

async function cacheAudio(force) {
  if (caching) return;
  caching = true;
  try {
    const list = (await manifestList()).audio || [];
    const cache = await caches.open(AUDIO);
    if (force) for (const k of await cache.keys()) await cache.delete(k);
    const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname.split('/').pop()));
    const wanted = new Set(list.map((p) => p.split('/').pop()));
    // remove clips no longer used
    for (const r of await cache.keys()) if (!wanted.has(new URL(r.url).pathname.split('/').pop())) await cache.delete(r);
    const todo = list.filter((p) => !have.has(p.split('/').pop()));
    let cached = list.length - todo.length;
    await broadcast({ type: 'audio-progress', total: list.length, cached, done: todo.length === 0 });
    const batch = 6;
    for (let i = 0; i < todo.length; i += batch) {
      await Promise.all(todo.slice(i, i + batch).map(async (p) => {
        try {
          const res = await fetch(p, { cache: 'reload' });
          if (res.ok) { await cache.put(p, res); cached++; }
        } catch (e) { /* offline: try again next launch */ }
      }));
      await broadcast({ type: 'audio-progress', total: list.length, cached, done: false });
    }
    await broadcast({ type: 'audio-progress', total: list.length, cached, done: cached >= list.length });
  } catch (e) {
    // precache.json missing (local dev) or offline
  } finally {
    caching = false;
  }
}
