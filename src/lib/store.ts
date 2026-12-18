import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, addMonths, today } from './dates.js'
import { uid } from './engine.js'
import type { MeterUnit, State } from './types.js'
import { emptyState, normalize } from './state.js'
import type { Unit } from './dates.js'
import { ApiError, api, mergeStates, type User } from './sync.js'
import { bumpPending, pendingAfterPush, shouldAdoptSw } from './offline.js'
import { clearMirror, mirror, readMirror, requestBackgroundPush } from './swsync.js'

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
    throw new Error('This file is not a Remember backup.')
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

/* ---------- Sample data for a quick tour ---------- */

export function sampleState(): State {
  const t = today()
  const s = emptyState()
  s.settings.onboarded = true
  const bike = uid()
  const ro = uid()
  s.assets = [
    {
      id: bike, name: 'Splendor bike', type: 'vehicle', categoryId: 'vehicle', make: 'Hero', model: 'Splendor Plus',
      identifier: 'TN 38 AB 1234', purchaseDate: addMonths(t, -30), purchasePrice: 82000, meterUnit: 'km', createdAt: t,
      readings: [
        { id: uid(), date: addDays(t, -70), value: 12000 },
        { id: uid(), date: addDays(t, -30), value: 13800 },
        { id: uid(), date: addDays(t, -2), value: 14820 },
      ],
    },
    {
      id: ro, name: 'Kitchen RO purifier', type: 'appliance', categoryId: 'home', make: 'Kent', purchaseDate: addMonths(t, -11),
      warrantyUntil: addDays(t, 20), readings: [], createdAt: t,
    },
  ]
  s.schedules = [
    { id: uid(), assetId: bike, title: 'Engine oil change', meterEvery: 3000, timeEvery: 6, timeUnit: 'month', baselineDate: addDays(t, -70), baselineReading: 12000, reminderDays: 7, reminderUnits: 300,
      records: [{ id: uid(), date: addDays(t, -70), reading: 12000, cost: 650, provider: 'Sri Murugan Motors' }] },
    { id: uid(), assetId: bike, title: 'Chain clean and lube', meterEvery: 600, baselineDate: addDays(t, -30), baselineReading: 13800, reminderDays: 7, reminderUnits: 100, records: [] },
    { id: uid(), assetId: ro, title: 'Filter change', timeEvery: 6, timeUnit: 'month', baselineDate: addMonths(addDays(t, 4), -6), reminderDays: 7, records: [] },
  ]
  s.tasks = [
    { id: uid(), title: 'Pay electricity bill', areaId: 'money', categoryId: 'bills', priority: 'high', status: 'active', dueDate: addDays(t, -1), recurrence: { every: 2, unit: 'month', anchor: 'schedule' }, reminders: [3, 0], history: [], createdAt: t },
    { id: uid(), title: 'Renew vehicle insurance', areaId: 'money', categoryId: 'insurance', priority: 'urgent', status: 'active', dueDate: addDays(t, 12), assetId: bike, recurrence: { every: 1, unit: 'year', anchor: 'schedule' }, reminders: [30, 7, 1], history: [], createdAt: t },
    { id: uid(), title: 'Water the plants', areaId: 'home', categoryId: 'home', priority: 'low', status: 'active', dueDate: t, recurrence: { every: 3, unit: 'day', anchor: 'completion' }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Call plumber about kitchen tap', areaId: 'home', waiting: { who: 'Plumber', since: addDays(t, -2), followUp: addDays(t, 1) }, categoryId: 'home', priority: 'medium', status: 'active', dueDate: addDays(t, 2), reminders: [0], history: [], createdAt: t },
    // timed blocks so the calendar has a realistic week
    { id: uid(), title: 'Morning walk', areaId: 'health', categoryId: 'health', priority: 'low', status: 'active', dueDate: t, dueTime: '06:30', durationMin: 45, recurrence: { every: 1, unit: 'day', anchor: 'schedule' }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Site visit: Ramesh house', areaId: 'career', categoryId: 'home', priority: 'high', status: 'active', dueDate: t, dueTime: '10:00', durationMin: 120, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Team stand-up', areaId: 'career', categoryId: 'other', priority: 'medium', status: 'active', dueDate: addDays(t, 1), dueTime: '09:30', durationMin: 30, recurrence: { every: 1, unit: 'day', anchor: 'schedule', weekdays: [1, 2, 3, 4, 5] }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Supplier call: cement order', areaId: 'career', categoryId: 'bills', priority: 'medium', status: 'active', dueDate: addDays(t, 1), dueTime: '11:00', durationMin: 45, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Lunch with family', categoryId: 'food', priority: 'low', status: 'active', dueDate: addDays(t, 2), dueTime: '13:00', durationMin: 60, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Doctor appointment', areaId: 'health', categoryId: 'health', priority: 'high', status: 'active', dueDate: addDays(t, 3), dueTime: '16:30', durationMin: 45, reminders: [1, 0], history: [], createdAt: t },
    { id: uid(), title: 'Kids tuition pickup', areaId: 'education', categoryId: 'education', priority: 'medium', status: 'active', dueDate: t, dueTime: '17:30', durationMin: 30, recurrence: { every: 1, unit: 'day', anchor: 'schedule', weekdays: [1, 2, 3, 4, 5] }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Gym', areaId: 'health', categoryId: 'health', priority: 'medium', status: 'active', dueDate: addDays(t, 1), dueTime: '18:30', durationMin: 60, recurrence: { every: 2, unit: 'day', anchor: 'schedule' }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Plan next week', areaId: 'career', categoryId: 'other', priority: 'medium', status: 'active', dueDate: addDays(t, 5), dueTime: '20:00', durationMin: 30, recurrence: { every: 1, unit: 'week', anchor: 'schedule' }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Review site estimates', areaId: 'career', pushes: [{ from: addDays(t, -4), to: addDays(t, -3), at: `${addDays(t, -4)}T09:00:00.000Z`, how: 'edit' }, { from: addDays(t, -3), to: addDays(t, -1), at: `${addDays(t, -3)}T09:00:00.000Z`, how: 'snooze' }, { from: addDays(t, -1), to: t, at: `${addDays(t, -1)}T09:00:00.000Z`, how: 'drag' }], categoryId: 'other', priority: 'medium', status: 'active', dueDate: t, dueTime: '15:00', durationMin: 90, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Buy tiles for bathroom', areaId: 'home', categoryId: 'shopping', priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Renew trade licence', areaId: 'career', steps: [{ id: uid(), title: 'Collect old licence papers', done: true }, { id: uid(), title: 'Fill in the renewal form', done: false }, { id: uid(), title: 'Pay the fee', done: false }], categoryId: 'bills', priority: 'high', status: 'active', reminders: [0], history: [], createdAt: t },
  ]
  const savingsId = uid()
  const goalId = uid()
  s.tasks.push({ id: uid(), title: 'Apply for passport renewal', areaId: 'travel', categoryId: 'other', priority: 'medium', status: 'active', dueDate: addDays(t, 20), reminders: [3, 0], history: [], createdAt: t, goalId })
  s.tasks.push({ id: uid(), title: 'Look up a tile shop with a showroom', areaId: 'home', priority: 'low', status: 'active', inbox: true, reminders: [0], history: [], createdAt: t })
  // sample tasks are never sent to Google Calendar
  s.tasks = s.tasks.map((x) => ({ ...x, sample: true }))
  s.subscriptions = [
    { id: uid(), name: 'Mobile postpaid', amount: 399, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 5), status: 'active', categoryId: 'bills', reminders: [3, 1], payments: [{ id: uid(), date: addMonths(addDays(t, 5), -1), amount: 399 }], createdAt: t },
    { id: uid(), name: 'Music streaming', amount: 119, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 2), trialEnds: addDays(t, 2), status: 'trial', categoryId: 'entertainment', reminders: [3, 1], payments: [], createdAt: t },
    { id: uid(), name: 'Cloud storage 100 GB', amount: 1300, cycleEvery: 1, cycleUnit: 'year', nextRenewal: addMonths(t, 4), status: 'active', categoryId: 'other', reminders: [7, 1], payments: [], createdAt: t },
  ]
  const first = t.slice(0, 8) + '01'
  s.incomes = [
    { id: uid(), name: 'Salary', type: 'salary', amount: 65000, every: 1, unit: 'month', nextDate: addMonths(first, 1), anchorDay: 1, active: true, createdAt: t,
      receipts: [0, 1, 2, 3].map((k) => ({ id: uid(), date: addMonths(first, -k), amount: 65000 })) },
    { id: uid(), name: 'House rent received', type: 'rent', amount: 9000, every: 1, unit: 'month', nextDate: addMonths(first, 1) .slice(0, 8) + '05', anchorDay: 5, active: true, createdAt: t,
      receipts: [0, 1, 2].map((k) => ({ id: uid(), date: addMonths(first.slice(0, 8) + '05', -k), amount: 9000 })).filter((r) => r.date <= t) },
  ]
  const exp: [number, number, string, string][] = [
    [0, 2400, 'food', 'Monthly groceries'], [-2, 850, 'transport', 'Petrol'], [-3, 640, 'food', 'Vegetables and milk'], [-5, 1999, 'shopping', 'Shoes'],
    [-6, 1840, 'bills', 'Electricity bill'], [-8, 450, 'entertainment', 'Movie'], [-31, 5200, 'food', 'Groceries'], [-33, 900, 'transport', 'Petrol'],
    [-40, 3200, 'shopping', 'Clothes'], [-45, 1200, 'health', 'Medicines'], [-62, 4800, 'food', 'Groceries'], [-70, 2500, 'education', 'School books'],
  ]
  s.received = [
    { id: uid(), date: addDays(t, -4), amount: 1999, kind: 'refund', from: 'Shoe shop', note: 'Returned shoes', createdAt: t },
    { id: uid(), date: addDays(t, -12), amount: 5000, kind: 'gift', from: 'Uncle', note: 'Birthday', createdAt: t },
  ]
  s.manualExpenses = exp.map(([d, amount, categoryId, note]) => ({ id: uid(), date: addDays(t, d), amount, categoryId, note }))
  s.budgets = [
    { id: uid(), name: 'Monthly spending', amount: 40000, period: 'month', createdAt: t },
    { id: uid(), name: 'Food & groceries', categoryId: 'food', amount: 3500, period: 'month', createdAt: t },
    { id: uid(), name: 'Fuel', categoryId: 'transport', amount: 1500, period: 'week', createdAt: t },
    { id: uid(), name: 'Shopping this quarter', categoryId: 'shopping', amount: 8000, period: 'quarter', createdAt: t },
  ]
  s.accounts = [
    { id: uid(), name: 'Savings account', kind: 'bank', balance: 185000, asOf: t, liability: false, createdAt: t },
    { id: uid(), name: 'Personal loan', kind: 'loan', balance: 60000, asOf: t, liability: true, createdAt: t },
  ]
  // a few past months so the net worth chart has a history
  s.netWorthSnaps = [5, 4, 3, 2, 1].map((k, i) => {
    const total = 168000 + i * 21500
    return { id: addMonths(t, -k).slice(0, 7), date: addMonths(t, -k), total, assets: total + 60000, liabilities: 60000, parts: {} }
  })
  s.renewals = [
    { id: uid(), title: 'Splendor bike insurance', kind: 'insurance', assetId: bike, expires: addDays(t, 18), cost: 1850, reminders: [30, 7, 1], every: 1, unit: 'year', history: [], createdAt: t },
    { id: uid(), title: 'Splendor bike PUC', kind: 'puc', assetId: bike, expires: addDays(t, 75), reminders: [30, 7, 1], every: 6, unit: 'month', history: [], createdAt: t },
  ]
  s.savingsGoals = [
    { id: savingsId, name: 'Japan trip 2027', target: 300000, targetDate: addMonths(t, 10), color: '#8c9bff', createdAt: t,
      deposits: [addMonths(t, -2), addMonths(t, -1), addDays(t, -3)].map((date) => ({ id: uid(), date, amount: 25000 })) },
  ]
  s.goals = [{ id: goalId, name: 'Japan 2027', color: '#8c9bff', targetDate: addMonths(t, 10), savingsGoalId: savingsId, createdAt: t }]
  return s
}
