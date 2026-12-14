/* Remember service worker: opens instantly and works offline (app shell cached ahead),
   and shows push notifications sent by the server. Built into dist/sw.js by vite.config.ts. */
const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const CACHE = 'remember-' + VERSION

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('remember-') && k !== CACHE) await caches.delete(k)
    await self.clients.claim()
  })())
})

async function fromCache(req, key) {
  const c = await caches.open(CACHE)
  const hit = await c.match(key || req, { ignoreSearch: !!key })
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok && res.type === 'basic') c.put(key || req, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  // the page itself: the cached app shell (a new version is picked up when this worker updates)
  if (req.mode === 'navigate') {
    e.respondWith(fromCache(req, '/index.html').catch(() => fetch(req)))
    return
  }
  // hashed build files never change; icons and fonts rarely do
  e.respondWith(fromCache(req).catch(() => fetch(req)))
})

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting() })

self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'Remember', body: e.data ? e.data.text() : '' } }
  e.waitUntil(self.registration.showNotification(d.title || 'Remember', {
    body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/' },
  }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL((e.notification.data && e.notification.data.url) || '/', location.origin).href
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const open = all.find((c) => new URL(c.url).origin === location.origin)
    if (open) { await open.focus(); open.postMessage({ type: 'open', url }); return }
    await self.clients.openWindow(url)
  })())
})
