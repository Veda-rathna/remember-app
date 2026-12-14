// Talking to the Remember server (Neon database behind Vercel API routes) and merging
// edits made on two devices at the same time.
import type { State } from './types'

export interface User { id: string; email: string; name: string }

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) { super(message) }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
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
}

type Item = { id: string }
const isIdList = (v: unknown): v is Item[] =>
  Array.isArray(v) && v.every((x) => x && typeof x === 'object' && typeof (x as Item).id === 'string')
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function mergeList(base: Item[], local: Item[], server: Item[]): Item[] {
  const b = new Map(base.map((x) => [x.id, x]))
  const l = new Map(local.map((x) => [x.id, x]))
  const out = server.filter((x) => {
    // drop items this device deleted (unless the other device changed them meanwhile)
    if (b.has(x.id) && !l.has(x.id)) return !same(b.get(x.id), x)
    return true
  }).map((x) => {
    const mine = l.get(x.id)
    // keep this device's version of items it changed
    return mine && !same(mine, b.get(x.id)) ? mine : x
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
