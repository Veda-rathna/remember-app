// Things tied to this phone or computer: the service worker (offline + push), push
// subscriptions, the install prompt, and system notifications.
import { api } from './sync.js'

export const swSupported = () => 'serviceWorker' in navigator
export const pushSupported = () => swSupported() && 'PushManager' in window && 'Notification' in window

let reg: Promise<ServiceWorkerRegistration | null> | null = null
export function registerSW(): Promise<ServiceWorkerRegistration | null> {
  if (!swSupported() || import.meta.env.DEV) return Promise.resolve(null)
  if (!reg) {
    reg = navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => null)
    reloadOnUpdate()
  }
  return reg
}

/**
 * The page opens from the cached app shell, so right after a deploy the old version shows
 * while the new one downloads. When the new version takes over, reload into it, waiting
 * until no dialog is open so nothing being typed is lost. Also check for a new version
 * whenever the app comes back to the front.
 */
function reloadOnUpdate() {
  const sw = navigator.serviceWorker
  // the very first install also "takes over"; that is not an update
  if (!sw.controller) return
  let done = false
  sw.addEventListener('controllerchange', () => {
    if (done) return
    done = true
    const tryReload = () => {
      if (document.querySelector('[role=dialog], [role=alertdialog]')) setTimeout(tryReload, 2000)
      else location.reload()
    }
    tryReload()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void reg?.then((r) => r?.update().catch(() => {}))
  })
}

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(s.length))
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

export async function pushState(): Promise<'unsupported' | 'denied' | 'on' | 'off'> {
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const r = await registerSW()
  const sub = await r?.pushManager.getSubscription()
  return sub ? 'on' : 'off'
}

/** Ask permission, subscribe this device and register it with the server. */
export async function enablePush(): Promise<string | null> {
  if (!pushSupported()) return 'This browser cannot receive notifications. On iPhone, first add Remember to the Home Screen.'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'Notifications are blocked. Allow them for this site in the browser settings.'
  const r = await registerSW()
  if (!r) return 'Could not start the background service.'
  await navigator.serviceWorker.ready
  const { publicKey } = await api.pushKey()
  let sub = await r.pushManager.getSubscription()
  if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  await api.pushSubscribe(sub.toJSON())
  return null
}

export async function disablePush() {
  const r = await registerSW()
  const sub = await r?.pushManager.getSubscription()
  if (!sub) return
  await api.pushUnsubscribe(sub.endpoint).catch(() => {})
  await sub.unsubscribe()
}

/** Show a system notification through the service worker (works better on phones than new Notification). */
export async function notify(title: string, body: string, tag?: string, url = '/') {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  const r = await registerSW()
  try {
    if (r) await r.showNotification(title, { body, tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url } })
    else new Notification(title, { body, tag, icon: '/icon-192.png' })
  } catch { /* ignore */ }
}

/* ---------- install prompt (Android / desktop Chrome and Edge) ---------- */
interface BIPEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: BIPEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIPEvent; listeners.forEach((f) => f()) })
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()) })
}
export const canInstall = () => !!deferred
export const onInstallChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export async function install() {
  if (!deferred) return false
  await deferred.prompt()
  const r = await deferred.userChoice
  deferred = null
  listeners.forEach((f) => f())
  return r.outcome === 'accepted'
}
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
export const isAndroid = () => /android/i.test(navigator.userAgent)
