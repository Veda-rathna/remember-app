// Files attached while offline wait here (IndexedDB) and are uploaded when the connection returns.
// The pure functions at the top are tested; the IndexedDB part below only stores and reads entries.
import type { Attachment, State } from './types.js'

export interface OutboxEntry {
  id: string
  userId: string
  name: string
  type: string
  /** base64, without the data: prefix */
  data: string
  addedAt: string
  target: { kind: 'task' | 'renewal'; id: string }
}

export function makeEntry(e: { id: string; userId: string; name: string; type: string; data: string; target: OutboxEntry['target']; now?: string }): OutboxEntry {
  return { id: e.id, userId: e.userId, name: e.name, type: e.type, data: e.data, addedAt: e.now ?? new Date().toISOString(), target: e.target }
}

/** Attachment shown on the item right away, until the file is uploaded. */
export function pendingAttachment(e: OutboxEntry, size: number): Attachment {
  return { id: e.id, name: e.name, type: e.type, size, addedAt: e.addedAt, pending: true }
}

/** Approximate size in bytes of a base64 string. */
export const base64Size = (b64: string) => Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0)

type Holder = { attachments?: Attachment[] }
const holders = (s: State): Holder[] => [...(s.tasks as Holder[]), ...((s.renewals ?? []) as Holder[])]

export const hasAttachment = (s: State, id: string) => holders(s).some((h) => h.attachments?.some((a) => a.id === id))

/** New state where the waiting attachment with this outbox id is replaced by the one the server returned. */
export function applyUploaded(s: State, outboxId: string, uploaded: Attachment): State {
  const map = (hs: Holder[]) => hs.map((h) => (h.attachments?.some((a) => a.id === outboxId)
    ? { ...h, attachments: h.attachments.map((a) => (a.id === outboxId ? { ...uploaded, pending: undefined } : a)) }
    : h))
  return { ...s, tasks: map(s.tasks as Holder[]) as State['tasks'], renewals: map((s.renewals ?? []) as Holder[]) as State['renewals'] }
}

/** New state without the waiting attachment (the file could not be uploaded, or was removed). */
export function dropAttachment(s: State, outboxId: string): State {
  const map = (hs: Holder[]) => hs.map((h) => {
    if (!h.attachments?.some((a) => a.id === outboxId)) return h
    const rest = h.attachments.filter((a) => a.id !== outboxId)
    return { ...h, attachments: rest.length ? rest : undefined }
  })
  return { ...s, tasks: map(s.tasks as Holder[]) as State['tasks'], renewals: map((s.renewals ?? []) as Holder[]) as State['renewals'] }
}

/** Upload queued files in order. Stops at the first lost connection; files that can never upload are dropped. */
export async function drain(
  entries: OutboxEntry[],
  io: {
    wanted: (id: string) => boolean
    upload: (e: OutboxEntry) => Promise<Attachment>
    uploaded: (id: string, a: Attachment) => void
    dropped: (e: OutboxEntry, reason: string) => void
    remove: (id: string) => Promise<void>
  },
): Promise<{ uploaded: number; left: number }> {
  let done = 0
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]
    if (!io.wanted(e.id)) { await io.remove(e.id); continue }
    try {
      const a = await io.upload(e)
      io.uploaded(e.id, a)
      await io.remove(e.id)
      done++
    } catch (err) {
      const status = (err as { status?: number }).status
      if (status === 0 || status === 401 || (status ?? 0) >= 500 || status === undefined) return { uploaded: done, left: entries.length - i }
      io.dropped(e, (err as Error).message)
      await io.remove(e.id)
    }
  }
  return { uploaded: done, left: 0 }
}

/* ---------- IndexedDB ---------- */
const DB = 'remember-outbox'
const STORE = 'files'

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }) }
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise<T>((res, rej) => {
    const t = db.transaction(STORE, mode)
    const r = fn(t.objectStore(STORE))
    t.oncomplete = () => { db.close(); res(r.result) }
    t.onerror = t.onabort = () => { db.close(); rej(t.error) }
  })
}
export const queueFile = (e: OutboxEntry) => tx('readwrite', (s) => s.put(e))
export const removeQueued = (id: string) => tx('readwrite', (s) => s.delete(id)).then(() => {})
export const clearQueued = async (userId: string) => { for (const e of await listQueued(userId)) await removeQueued(e.id) }
export async function listQueued(userId: string): Promise<OutboxEntry[]> {
  try {
    const all = await tx<OutboxEntry[]>('readonly', (s) => s.getAll())
    return all.filter((e) => e.userId === userId).sort((a, b) => a.addedAt.localeCompare(b.addedAt))
  } catch { return [] }
}
