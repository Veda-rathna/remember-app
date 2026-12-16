// Android Chrome can finish saving after the app is closed (Background Sync). The app keeps a
// copy of unsaved data in IndexedDB for the service worker (sw/sw.js reads the same database).
import type { SwEntry } from './offline.js'

const DB = 'remember-sync'
const STORE = 'state'

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE) }
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise<T>((res, rej) => {
    const t = db.transaction(STORE, mode)
    const r = fn(t.objectStore(STORE))
    t.oncomplete = () => { db.close(); res(r.result) }
    t.onerror = t.onabort = () => { db.close(); rej(t.error) }
  })
}

const supported = () => typeof indexedDB !== 'undefined' && 'serviceWorker' in navigator && typeof SyncManager !== 'undefined'
declare const SyncManager: unknown

/** Keep the unsaved copy for the service worker; remove it once everything is saved. */
export function mirror(userId: string, entry: { data: unknown; rev: number; dirty: boolean }) {
  if (!supported()) return
  void (entry.dirty ? run('readwrite', (s) => s.put(entry, userId)) : run('readwrite', (s) => s.delete(userId))).catch(() => {})
}

export async function readMirror(userId: string): Promise<SwEntry | null> {
  if (!supported()) return null
  try { return ((await run<SwEntry | undefined>('readonly', (s) => s.get(userId))) ?? null) } catch { return null }
}

export function clearMirror(userId: string) {
  if (typeof indexedDB === 'undefined') return
  void run('readwrite', (s) => s.delete(userId)).catch(() => {})
}

/** Ask the browser to wake the service worker when the connection returns (Android Chrome only). */
export function requestBackgroundPush() {
  if (!supported()) return
  void navigator.serviceWorker.ready
    .then((r) => (r as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }).sync?.register('remember-push'))
    .catch(() => {})
}
