import { useCallback, useEffect, useRef, useState } from 'react'
import type { MeterUnit, State } from './types.js'
import { emptyState, normalize } from './state.js'
import type { Unit } from './dates.js'
import { ApiError, api, mergeStates, type User } from './sync.js'
import { bumpPending, pendingAfterPush, shouldAdoptSw } from './offline.js'
import { clearMirror, mirror, readMirror, requestBackgroundPush } from './swsync.js'

// Storage names (localStorage, IndexedDB, the session cookie, the Google event tag) keep the app's
// first name, Remember, on purpose: renaming them would lose people's saved data and sign them out.
const KEY = 'remember.v1'

export { DEFAULT_CATEGORIES, emptyState, normalize } from './state.js'

/* ---------- Local copy on this device ---------- */
// Before accounts existed all data lived only in this browser under LEGACY_KEY.
// On the first sign-in it is moved into the account and kept as a backup copy.
const LEGACY_BACKUP = 'remember.v1.backup'
const cacheKey = (userId: string) => `remember.cache.${userId}`
interface Cache { data: State; base: State; rev: number; dirty: boolean; /** edits since the last successful save */ pending?: number; /** ISO time of the last successful save or fetch */ lastSynced?: string }

function readCache(userId: string): Cache | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId))
    if (!raw) return null
    const c = JSON.parse(raw) as Cache
    return { ...c, data: normalize(c.data), base: normalize(c.base) }
  } catch { return null }
}
function writeCache(userId: string, c: Cache) {
  try { localStorage.setItem(cacheKey(userId), JSON.stringify(c)) } catch { /* storage full: the server still has it */ }
}
export function clearCache(userId: string) { localStorage.removeItem(cacheKey(userId)); clearMirror(userId) }

function takeLegacy(): State | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = normalize(JSON.parse(raw) as State)
    localStorage.setItem(LEGACY_BACKUP, raw)
    localStorage.removeItem(KEY)
    const empty = !s.tasks.length && !s.assets.length && !s.subscriptions.length && !s.manualExpenses.length && !s.incomes.length && !s.plans.length
    return empty ? null : s
  } catch { return null }
}

export type SyncStatus = 'loading' | 'saved' | 'saving' | 'offline' | 'error'

/**
 * App data for the signed-in user. The Neon database (through /api/state) is the source of
 * truth; a copy is kept on the device so the app opens instantly and works offline. Edits
 * are saved to the server a moment after they happen; edits from two devices are merged.
 */
export function useCloudStore(user: User, opts: { onSignedOut: () => void; onNotice: (msg: string) => void }) {
  const [cache] = useState(() => readCache(user.id))
  const [state, setState] = useState<State>(() => cache?.data ?? emptyState())
  const [status, setStatus] = useState<SyncStatus>('loading')
  const [ready, setReady] = useState(!!cache)
  const [loadError, setLoadError] = useState('')
  const [pending, setPending] = useState(cache?.dirty ? (cache.pending ?? 1) : 0)
  const [lastSynced, setLastSynced] = useState<string | undefined>(cache?.lastSynced)
  const stateRef = useRef(state)
  const optsRef = useRef(opts)
  optsRef.current = opts
  const s = useRef({ rev: cache?.rev ?? -1, base: cache?.base ?? emptyState(), dirty: cache?.dirty ?? false, pending: cache?.dirty ? (cache.pending ?? 1) : 0, lastSynced: cache?.lastSynced as string | undefined, loaded: !!cache, busy: false, timer: 0 as ReturnType<typeof setTimeout> | 0 }).current

  const set = useCallback((next: State) => { stateRef.current = next; setState(next) }, [])
  const persist = useCallback(() => {
    if (!s.loaded) return
    writeCache(user.id, { data: stateRef.current, base: s.base, rev: s.rev, dirty: s.dirty, pending: s.pending, lastSynced: s.lastSynced })
    mirror(user.id, { data: stateRef.current, rev: s.rev, dirty: s.dirty })
  }, [s, user.id])
  const synced = useCallback(() => {
    s.lastSynced = new Date().toISOString()
    setLastSynced(s.lastSynced)
  }, [s])
  const setCount = useCallback((n: number) => { s.pending = n; setPending(n) }, [s])

  const applyServer = useCallback((data: State | null, rev: number) => {
    const server = normalize(data)
    if (data === null) { s.rev = 0; s.base = emptyState(); s.dirty = true; return }
    if (s.dirty) {
      const merged = mergeStates(s.base, stateRef.current, server)
      set(merged)
      s.dirty = JSON.stringify(merged) !== JSON.stringify(server)
    } else set(server)
    s.base = server
    s.rev = rev
  }, [s, set])

  const fail = useCallback((e: unknown) => {
    const err = e as ApiError
    if (err.status === 401) optsRef.current.onSignedOut()
    else setStatus(err.status === 0 ? 'offline' : 'error')
  }, [])

  const push = useCallback(async (): Promise<boolean> => {
    if (s.busy || !s.loaded || s.rev < 0) return false
    if (!s.dirty) { setStatus('saved'); return true }
    s.busy = true
    setStatus('saving')
    const sent = stateRef.current
    let again = false
    try {
      const { rev } = await api.putState(sent, s.rev)
      s.rev = rev
      s.base = sent
      s.dirty = stateRef.current !== sent
      again = s.dirty
      synced()
      if (!again) { setStatus('saved'); setCount(pendingAfterPush(s.pending, false)) }
    } catch (e) {
      const err = e as ApiError
      if (err.status === 409) {
        const b = err.body as { data: State | null; rev: number }
        applyServer(b.data, b.rev)
        again = true
      } else {
        fail(e)
        if (err.status === 0) requestBackgroundPush()
      }
    } finally {
      s.busy = false
      persist()
    }
    if (again) return push()
    return !s.dirty
  }, [s, applyServer, fail, persist, synced, setCount])

  const schedule = useCallback((ms = 1200) => {
    if (s.timer) clearTimeout(s.timer)
    s.timer = setTimeout(() => { s.timer = 0; void push() }, ms)
  }, [s, push])

  const pull = useCallback(async () => {
    if (s.busy) return
    s.busy = true
    try {
      const { data, rev } = await api.getState()
      if (!s.loaded) {
        // First time on this device for this account.
        const legacy = takeLegacy()
        if (data === null) {
          s.rev = 0
          s.base = emptyState()
          set(legacy ?? stateRef.current)
          s.dirty = true
        } else {
          const server = normalize(data)
          s.rev = rev
          s.base = server
          if (legacy) { set(mergeStates(emptyState(), legacy, server)); s.dirty = true } else set(server)
        }
        if (legacy) optsRef.current.onNotice('Your data saved on this device has been moved into your account.')
        s.loaded = true
        setReady(true)
        setLoadError('')
      } else if (data === null || rev > s.rev) applyServer(data, rev)
      synced()
      if (!s.dirty) setCount(0)
      setStatus(s.dirty ? 'saving' : 'saved')
    } catch (e) {
      if (!s.loaded) setLoadError((e as ApiError).status === 0 ? 'No internet connection. Your data needs the internet the first time on a new device.' : (e as Error).message)
      fail(e)
    } finally {
      s.busy = false
      persist()
    }
    if (s.dirty) void push()
  }, [s, set, applyServer, fail, persist, push, synced, setCount])

  // Load once, then keep in step with other devices.
  useEffect(() => {
    // If the service worker saved this device's edits while the app was closed, take over its revision.
    const adopt = async () => {
      if (!s.loaded || !s.dirty) return
      const entry = await readMirror(user.id)
      const same = !!entry && JSON.stringify(entry.data) === JSON.stringify(stateRef.current)
      if (entry && shouldAdoptSw({ rev: s.rev, dirty: s.dirty }, entry, same)) {
        s.base = normalize(entry.data as State)
        s.rev = entry.rev
        s.dirty = false
        setCount(0)
        persist()
      }
    }
    void adopt().catch(() => {}).then(() => pull())
    const again = () => { if (document.visibilityState === 'visible') { if (s.dirty) void push(); else void pull() } }
    const t = setInterval(again, 60_000)
    document.addEventListener('visibilitychange', again)
    window.addEventListener('online', again)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', again); window.removeEventListener('online', again) }
  }, [s, pull, push, user.id, persist, setCount])

  // Retry while offline or after an error.
  useEffect(() => {
    if (status !== 'offline' && status !== 'error') return
    const t = setTimeout(() => (s.dirty ? push() : pull()), 20_000)
    return () => clearTimeout(t)
  }, [status, s, push, pull])

  const change = useCallback((next: State) => {
    set(next)
    s.dirty = true
    setCount(bumpPending(s.pending))
    persist()
    setStatus('saving')
    schedule()
  }, [s, set, persist, schedule, setCount])

  const update = useCallback((fn: (draft: State) => void) => {
    const next = structuredClone(stateRef.current)
    fn(next)
    change(next)
  }, [change])
  const replace = useCallback((next: State) => change(next), [change])

  /** Save anything pending now (used before signing out). */
  const flush = useCallback(async () => { if (s.timer) { clearTimeout(s.timer); s.timer = 0 } return push() }, [s, push])
  const retry = useCallback(() => { setLoadError(''); void pull() }, [pull])

  /** Fetch the latest copy now (e.g. after the server changed it during a Google sync). */
  const refresh = useCallback(() => (s.dirty ? push() : pull()), [s, push, pull])

  return { state, update, replace, status, ready, loadError, flush, retry, refresh, pending, lastSynced }
}

export function validateImport(data: unknown): State {
  const s = data as State
  if (!s || typeof s !== 'object' || !Array.isArray(s.tasks) || !Array.isArray(s.assets) || !Array.isArray(s.subscriptions))
    throw new Error('This file is not a Lifora backup.')
  return normalize(s)
}

/* ---------- Maintenance templates ---------- */

export interface TemplateItem {
  title: string
  timeEvery?: number
  timeUnit?: Unit
  meterEvery?: number
}
export interface Template {
  id: string
  label: string
  assetType: 'vehicle' | 'appliance' | 'machine'
  meterUnit?: MeterUnit
  items: TemplateItem[]
}

export const TEMPLATES: Template[] = [
  {
    id: 'two-wheeler', label: 'Two-wheeler', assetType: 'vehicle', meterUnit: 'km',
    items: [
      { title: 'Engine oil change', meterEvery: 3000, timeEvery: 6, timeUnit: 'month' },
      { title: 'General service', meterEvery: 3000, timeEvery: 4, timeUnit: 'month' },
      { title: 'Air filter clean / replace', meterEvery: 6000, timeEvery: 12, timeUnit: 'month' },
      { title: 'Chain clean and lube', meterEvery: 600 },
    ],
  },
  {
    id: 'car', label: 'Car', assetType: 'vehicle', meterUnit: 'km',
    items: [
      { title: 'Periodic service (oil + filter)', meterEvery: 10000, timeEvery: 12, timeUnit: 'month' },
      { title: 'Tyre rotation', meterEvery: 10000 },
      { title: 'AC service', timeEvery: 12, timeUnit: 'month' },
      { title: 'Wheel alignment', meterEvery: 5000, timeEvery: 6, timeUnit: 'month' },
    ],
  },
  { id: 'ro', label: 'RO water purifier', assetType: 'appliance', items: [{ title: 'Filter change', timeEvery: 6, timeUnit: 'month' }, { title: 'Membrane check', timeEvery: 12, timeUnit: 'month' }] },
  { id: 'ac', label: 'Air conditioner', assetType: 'appliance', items: [{ title: 'Filter clean', timeEvery: 1, timeUnit: 'month' }, { title: 'AC service', timeEvery: 6, timeUnit: 'month' }] },
  { id: 'inverter', label: 'Inverter battery', assetType: 'appliance', items: [{ title: 'Distilled water top-up', timeEvery: 2, timeUnit: 'month' }] },
  { id: 'generator', label: 'Generator', assetType: 'machine', meterUnit: 'hours', items: [{ title: 'Engine oil change', meterEvery: 250, timeEvery: 6, timeUnit: 'month' }, { title: 'Air filter', meterEvery: 500 }] },
]
