/* =========================================================
   舌尖上的我们 · Service Worker
   策略：
   - 页面导航（HTML）：网络优先 → 保证发新版后立刻生效，断网才回落到缓存
   - 图标 / manifest / sw.js 之外的静态资源：缓存优先
   - 跨域请求（Supabase 数据库、Storage 照片）：一律直连，不拦截不缓存
   发新版时把 VERSION 改一下，旧缓存会在 activate 阶段被清掉
   ========================================================= */

const VERSION = 'lila-v15';
const CACHE = 'lila-' + VERSION;
const SCOPE = self.registration ? self.registration.scope : self.location.href.replace(/sw\.js.*$/, '');
const INDEX = new URL('index.html', SCOPE).href;
const SHELL = [
  new URL('./', SCOPE).href,
  INDEX,
  new URL('manifest.json', SCOPE).href,
  new URL('icon-192.png', SCOPE).href,
  new URL('icon-512.png', SCOPE).href,
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 逐个添加：任何一个 404 都不影响整体安装
    await Promise.all(SHELL.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('lila-') && k !== CACHE).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  // 跨域（Supabase 等）不接管
  if (url.origin !== self.location.origin) return;

  // 1) 页面导航：网络优先
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        if (fresh && fresh.ok) cache.put(INDEX, fresh.clone());
        return fresh;
      } catch (_) {
        const cache = await caches.open(CACHE);
        return (await cache.match(INDEX)) || (await cache.match(new URL('./', SCOPE).href)) || Response.error();
      }
    })());
    return;
  }

  // 2) 静态资源：缓存优先
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (_) {
      return Response.error();
    }
  })());
});
