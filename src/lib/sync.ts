// Talking to the Remember server (Neon database behind Vercel API routes) and merging
// edits made on two devices at the same time.
import type { Attachment, State } from './types.js'

export interface User { id: string; email: string; name: string }

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) { super(message) }
}

type Boot = Record<string, Promise<{ status: number; body: unknown }> | undefined>
/** Requests index.html started before the app code arrived (used once each). */
async function fromBoot<T>(url: string): Promise<T | undefined> {
  const boot = (globalThis as { __boot?: Boot }).__boot
  const p = boot?.[url]
  if (!p) return undefined
  delete boot![url]
  const r = await p.catch(() => null)
  if (!r || r.status === 0) return undefined
  if (r.status < 200 || r.status >= 300) throw new ApiError(r.status, (r.body as { error?: string })?.error || `Error ${r.status}`, r.body)
  return r.body as T
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  if (method === 'GET') { const b = await fromBoot<T>(url); if (b !== undefined) return b }
  let res: Response
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'No internet connection.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || `Error ${res.status}`, data)
  return data as T
}

export const api = {
  me: () => call<{ user: User }>('GET', '/api/me'),
  signup: (email: string, password: string, name: string) => call<{ user: User }>('POST', '/api/auth/signup', { email, password, name }),
  login: (email: string, password: string) => call<{ user: User }>('POST', '/api/auth/login', { email, password }),
  logout: () => call<{ ok: true }>('POST', '/api/auth/logout', {}),
  getState: () => call<{ data: State | null; rev: number }>('GET', '/api/state'),
  putState: (data: State, baseRev: number) => call<{ rev: number }>('PUT', '/api/state', { data, baseRev }),
  pushKey: () => call<{ publicKey: string }>('GET', '/api/push/key'),
  pushSubscribe: (subscription: PushSubscriptionJSON) => call<{ ok: true; devices: number }>('POST', '/api/push/subscribe', { subscription }),
  pushUnsubscribe: (endpoint: string) => call<{ ok: true }>('POST', '/api/push/unsubscribe', { endpoint }),
  pushTest: () => call<{ sent: number }>('POST', '/api/push/test', {}),
  googleStatus: () => call<GoogleStatus>('GET', '/api/google/status'),
  googleSync: () => call<{ pulled: number; pushed: number; removed: number; changed: boolean }>('POST', '/api/google/sync', {}),
  googleDisconnect: () => call<{ ok: true }>('POST', '/api/google/disconnect', {}),
  googlePreview: () => call<GooglePreview>('POST', '/api/google/preview', {}),
  googleStart: (allow: number) => call<{ pulled: number; pushed: number; removed: number; changed: boolean; paused?: string }>('POST', '/api/google/start', { allow }),
  googlePause: () => call<{ ok: true }>('POST', '/api/google/pause', {}),
  googleUndo: () => call<{ google: number; local: number }>('POST', '/api/google/undo', {}),
  googleRemove: (tasks: boolean) => call<{ removed: number; tasks: number }>('POST', '/api/google/remove', { tasks }),
  uploadFile: (name: string, type: string, data: string) => call<Attachment>('POST', '/api/attachments', { name, type, data }),
  deleteFile: (id: string) => call<{ ok: true }>('DELETE', `/api/attachments?id=${encodeURIComponent(id)}`),
}

export interface GoogleStatus {
  configured: boolean; connected: boolean; email: string; lastSync: string | null; lastError: string | null
  /** review: waiting for the person to check the first sync; on: syncing; paused */
  mode?: 'review' | 'on' | 'paused'; needsReconnect?: boolean; calendar?: string; hasCalendar?: boolean
  last?: { id: number; at: string; summary: { pulled: number; pushed: number; removed: number }; undone: boolean } | null
}
export interface GooglePreview {
  toGoogle: { create: number; update: number; remove: number; move: number; titles: string[] }
  fromGoogle: { add: number; update: number; titles: string[] }
  calendar: string; needsReconnect: boolean
}

type Item = { id: string }
const isIdList = (v: unknown): v is Item[] =>
  Array.isArray(v) && v.every((x) => x && typeof x === 'object' && typeof (x as Item).id === 'string')
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Lists of items with ids are merged item by item, number maps (like Habit.log) key by key, anything else takes this device's value if it changed it. */
function mergeItem(base: Item, local: Item, server: Item): Item {
  const B = base as unknown as Record<string, unknown>, L = local as unknown as Record<string, unknown>, S = server as unknown as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of new Set([...Object.keys(S), ...Object.keys(L)])) {
    const bv = B[k], lv = L[k], sv = S[k]
    let v: unknown
    if (same(lv, sv)) v = lv
    else if (Array.isArray(lv) && Array.isArray(sv) && lv.length + sv.length > 0 && isIdList(lv) && isIdList(sv)) v = mergeList(isIdList(bv) ? bv : [], lv, sv)
    else if (isPlain(lv) && isPlain(sv) && Object.values({ ...lv, ...sv }).every((x) => typeof x === 'number')) {
      const bm = isPlain(bv) ? bv : {}
      const m: Record<string, number> = {}
      for (const key of new Set([...Object.keys(lv), ...Object.keys(sv)])) {
        const lc = !same(lv[key], bm[key]), sc = !same(sv[key], bm[key])
        const val = lc && sc ? Math.max(Number(lv[key] ?? 0), Number(sv[key] ?? 0)) : lc ? lv[key] : sc ? sv[key] : bm[key]
        if (val !== undefined) m[key] = val as number
      }
      v = m
    } else v = !same(lv, bv) ? lv : sv
    if (v !== undefined) out[k] = v
  }
  return out as unknown as Item
}

function mergeList(base: Item[], local: Item[], server: Item[]): Item[] {
  const b = new Map(base.map((x) => [x.id, x]))
  const l = new Map(local.map((x) => [x.id, x]))
  const out = server.filter((x) => {
    // drop items this device deleted (unless the other device changed them meanwhile)
    if (b.has(x.id) && !l.has(x.id)) return !same(b.get(x.id), x)
    return true
  }).map((x) => {
    const mine = l.get(x.id)
    const was = b.get(x.id)
    if (!mine || same(mine, was)) return x
    // both devices changed it: combine field by field instead of losing one side
    if (was && !same(was, x)) return mergeItem(was, mine, x)
    // keep this device's version of items it changed
    return mine
  })
  const have = new Set(out.map((x) => x.id))
  // add items created on this device; keep this device's order for them
  for (const x of local) if (!b.has(x.id) && !have.has(x.id)) out.push(x)
  return out
}

/**
 * Three-way merge: `base` is the last copy both sides agreed on, `local` has this device's
 * edits, `server` has the other device's. Lists are merged item by item; other values take
 * this device's value only if it changed it.
 */
export function mergeStates(base: State, local: State, server: State): State {
  const out: Record<string, unknown> = { ...server }
  const B = base as unknown as Record<string, unknown>
  const L = local as unknown as Record<string, unknown>
  for (const key of new Set([...Object.keys(L), ...Object.keys(server)])) {
    const bv = B[key], lv = L[key], sv = (server as unknown as Record<string, unknown>)[key]
    if (same(lv, bv)) continue // this device didn't touch it
    if (isIdList(lv) && isIdList(sv)) out[key] = mergeList(isIdList(bv) ? bv : [], lv, sv)
    else if (key === 'settings' && lv && sv && typeof lv === 'object' && typeof sv === 'object') {
      const bs = (bv ?? {}) as Record<string, unknown>
      const merged: Record<string, unknown> = { ...(sv as object) }
      for (const [k, v] of Object.entries(lv)) if (!same(v, bs[k])) merged[k] = v
      out[key] = merged
    } else out[key] = lv
  }
  return out as unknown as State
}
