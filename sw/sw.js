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

/* Background Sync (Android Chrome): if the app was closed while edits were waiting to be saved,
   save them now. The app keeps a copy of unsaved data in IndexedDB ('remember-sync' > 'state').
   Only when no app window is open (otherwise the app saves itself). A conflict or any error does
   nothing: the app merges on its next start. */
function syncDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('remember-sync', 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('state') }
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
function idb(db, mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction('state', mode)
    const r = fn(t.objectStore('state'))
    t.oncomplete = () => res(r.result)
    t.onerror = t.onabort = () => rej(t.error)
  })
}
async function pushFromWorker() {
  const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (open.length) return
  const db = await syncDb()
  try {
    const keys = await idb(db, 'readonly', (s) => s.getAllKeys())
    for (const key of keys) {
      const entry = await idb(db, 'readonly', (s) => s.get(key))
      if (!entry || !entry.dirty || entry.syncedBySw) continue
      const res = await fetch('/api/state', {
        method: 'PUT', credentials: 'include', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: entry.data, baseRev: entry.rev }),
      })
      if (res.status !== 200) continue
      const body = await res.json().catch(() => null)
      if (!body || typeof body.rev !== 'number') continue
      await idb(db, 'readwrite', (s) => s.put({ data: entry.data, rev: body.rev, dirty: false, syncedBySw: true }, key))
    }
  } finally { db.close() }
}
self.addEventListener('sync', (e) => {
  if (e.tag === 'remember-push') e.waitUntil(pushFromWorker())
})
