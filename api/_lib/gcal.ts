// Two-way Google Calendar sync for one user.
//  - Pull: events in a window (yesterday .. +60 days) become tasks (source 'google'); changes in
//    Google update those tasks unless the task was also changed in Remember (then Remember wins).
//  - Push: timed tasks from Remember become events (repeating tasks as repeating events); edits
//    are patched, deleted or archived tasks remove their event.
// Links (task <-> event, with a hash of what was last synced) live in gcal_links, not in the
// user's data, so the app's data document stays small.
import { createHash, randomUUID } from 'node:crypto'
import type { Query, Row } from './db.js'
import { addDays } from '../../src/lib/dates.js'
import { normalize } from '../../src/lib/state.js'
import type { State, Task } from '../../src/lib/types.js'
import { localNow } from './notify.js'

const API = 'https://www.googleapis.com/calendar/v3'
export const SCOPES = 'openid email https://www.googleapis.com/auth/calendar.events'

declare global {
  // eslint-disable-next-line no-var
  var __rememberFetch: typeof fetch | undefined
}
const http = (...a: Parameters<typeof fetch>) => (globalThis.__rememberFetch ?? fetch)(...a)

export function googleConfig() {
  const id = process.env.GOOGLE_CLIENT_ID, secret = process.env.GOOGLE_CLIENT_SECRET
  return id && secret ? { id, secret } : null
}

export class GoogleError extends Error { constructor(public status: number, message: string) { super(message) } }

interface Acct { user_id: string; refresh_token: string; access_token: string; expires_at: number; calendar_id: string }
interface Link { task_id: string; event_id: string; origin: 'app' | 'google'; hash: string; etag: string }
export interface GEvent {
  id: string; etag?: string; status?: string; summary?: string; description?: string
  start?: { date?: string; dateTime?: string; timeZone?: string }; end?: { date?: string; dateTime?: string; timeZone?: string }
  recurringEventId?: string; recurrence?: string[]
  extendedProperties?: { private?: Record<string, string> }
}

async function accessToken(q: Query, a: Acct): Promise<string> {
  if (a.access_token && Number(a.expires_at) > Date.now() + 60_000) return a.access_token
  const cfg = googleConfig()
  if (!cfg) throw new GoogleError(503, 'Google sync is not set up on the server.')
  const r = await http('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.id, client_secret: cfg.secret, refresh_token: a.refresh_token, grant_type: 'refresh_token' }),
  })
  const b = await r.json() as { access_token?: string; expires_in?: number; error?: string }
  if (!r.ok || !b.access_token) {
    const msg = b.error === 'invalid_grant' ? 'Google sign-in has expired. Connect Google Calendar again.' : `Google token error (${b.error ?? r.status})`
    await q(`update google_accounts set last_error = $2 where user_id = $1`, [a.user_id, msg])
    throw new GoogleError(401, msg)
  }
  a.access_token = b.access_token
  a.expires_at = Date.now() + (b.expires_in ?? 3600) * 1000
  await q(`update google_accounts set access_token = $2, expires_at = $3 where user_id = $1`, [a.user_id, a.access_token, a.expires_at])
  return a.access_token
}

async function gcall<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const r = await http(API + path, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  if (r.status === 204) return {} as T
  const b = await r.json().catch(() => ({})) as T & { error?: { message?: string } }
  if (!r.ok) throw new GoogleError(r.status, b.error?.message || `Google Calendar error ${r.status}`)
  return b
}

/* ---------- mapping ---------- */

const pad = (n: number) => String(n).padStart(2, '0')
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

export function rrule(t: Task): string[] | undefined {
  const r = t.recurrence
  if (!r || r.anchor !== 'schedule') return undefined
  if (r.unit === 'day' && r.every === 1 && r.weekdays?.length) return [`RRULE:FREQ=WEEKLY;BYDAY=${r.weekdays.map((d) => BYDAY[d]).join(',')}`]
  const f = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[r.unit]
  return [`RRULE:FREQ=${f}${r.every > 1 ? `;INTERVAL=${r.every}` : ''}`]
}

/** What is synced. A repeating task's date moves on when it is done, which must not move the series. */
export function taskHash(t: Task): string {
  const series = !!rrule(t)
  const v = [t.title, series ? '' : t.dueDate, t.dueTime ?? '', t.durationMin ?? '', t.notes ?? '', (rrule(t) ?? []).join()]
  return createHash('sha1').update(JSON.stringify(v)).digest('base64url').slice(0, 16)
}

export function toEvent(t: Task, tz: string, dflt = 60): Record<string, unknown> {
  const ev: Record<string, unknown> = {
    summary: t.title, description: t.notes ?? '',
    extendedProperties: { private: { rememberTask: t.id } },
    recurrence: rrule(t) ?? [],
  }
  if (t.dueTime) {
    const [h, m] = t.dueTime.split(':').map(Number)
    const end = h * 60 + m + Math.max(5, t.durationMin ?? dflt)
    const endDate = addDays(t.dueDate!, Math.floor(end / 1440))
    ev.start = { dateTime: `${t.dueDate}T${t.dueTime}:00`, timeZone: tz }
    ev.end = { dateTime: `${endDate}T${pad(Math.floor((end % 1440) / 60))}:${pad(end % 60)}:00`, timeZone: tz }
  } else {
    ev.start = { date: t.dueDate }
    ev.end = { date: addDays(t.dueDate!, 1) }
  }
  return ev
}

export function fromEvent(e: GEvent, tz: string): Pick<Task, 'title' | 'notes' | 'dueDate' | 'dueTime' | 'durationMin'> {
  const title = e.summary?.trim() || '(No title)'
  const notes = e.description?.trim() || undefined
  if (e.start?.date) return { title, notes, dueDate: e.start.date, dueTime: undefined, durationMin: undefined }
  const s = new Date(e.start?.dateTime ?? 0)
  const en = new Date(e.end?.dateTime ?? e.start?.dateTime ?? 0)
  const l = localNow(s, tz)
  return { title, notes, dueDate: l.date, dueTime: `${pad(Math.floor(l.min / 60))}:${pad(l.min % 60)}`, durationMin: Math.max(5, Math.round((en.getTime() - s.getTime()) / 60000)) || 60 }
}

/* ---------- sync ---------- */

async function listEvents(token: string, cal: string, from: Date, to: Date): Promise<GEvent[]> {
  const out: GEvent[] = []
  let page: string | undefined
  for (let i = 0; i < 10; i++) {
    const qs = new URLSearchParams({ singleEvents: 'true', showDeleted: 'true', maxResults: '250', timeMin: from.toISOString(), timeMax: to.toISOString() })
    if (page) qs.set('pageToken', page)
    const r = await gcall<{ items?: GEvent[]; nextPageToken?: string }>(token, 'GET', `/calendars/${encodeURIComponent(cal)}/events?${qs}`)
    out.push(...(r.items ?? []))
    page = r.nextPageToken
    if (!page) break
  }
  return out
}

const linkRows = async (q: Query, userId: string) =>
  (await q(`select task_id, event_id, origin, hash, etag from gcal_links where user_id = $1`, [userId])) as unknown as Link[]
const saveLink = (q: Query, userId: string, l: Link) =>
  q(`insert into gcal_links (user_id, task_id, event_id, origin, hash, etag) values ($1, $2, $3, $4, $5, $6)
     on conflict (user_id, task_id) do update set event_id = excluded.event_id, origin = excluded.origin, hash = excluded.hash, etag = excluded.etag`,
    [userId, l.task_id, l.event_id, l.origin, l.hash, l.etag])
const dropLink = (q: Query, userId: string, taskId: string) => q(`delete from gcal_links where user_id = $1 and task_id = $2`, [userId, taskId])

export interface SyncResult { pulled: number; pushed: number; removed: number; changed: boolean; rev?: number }

/** Pull step: pure apart from reading. Returns the new task list and the link changes to store. */
export function applyPull(st: State, events: GEvent[], links: Link[], tz: string, ref: string) {
  const tasks = new Map(st.tasks.map((t) => [t.id, t]))
  const byEvent = new Map(links.map((l) => [l.event_id, l]))
  const save: Link[] = []
  const drop: string[] = []
  let pulled = 0
  for (const e of events) {
    if (e.recurringEventId && byEvent.has(e.recurringEventId)) continue // an instance of a series Remember created
    const mine = e.extendedProperties?.private?.rememberTask
    let link = byEvent.get(e.id)
    if (!link && mine) {
      if (e.recurringEventId || e.status === 'cancelled') continue
      const t = tasks.get(mine)
      if (t) { link = { task_id: t.id, event_id: e.id, origin: 'app', hash: taskHash(t), etag: e.etag ?? '' }; save.push(link); byEvent.set(e.id, link) }
      continue
    }
    if (e.status === 'cancelled') {
      if (!link) continue
      const t = tasks.get(link.task_id)
      // deleted in Google: archive (not delete) so nothing is lost by mistake
      if (t && t.status === 'active') { tasks.set(t.id, { ...t, status: 'archived' }); pulled++ }
      drop.push(link.task_id)
      continue
    }
    const f = fromEvent(e, tz)
    if (link) {
      if (link.etag && link.etag === e.etag) continue
      const t = tasks.get(link.task_id)
      if (!t) continue
      if (taskHash(t) === link.hash) {
        const series = !!rrule(t)
        const next: Task = { ...t, title: f.title, notes: f.notes, dueTime: f.dueTime, durationMin: f.durationMin, ...(series ? {} : { dueDate: f.dueDate }) }
        if (taskHash(next) !== link.hash) { tasks.set(t.id, next); pulled++ }
        save.push({ ...link, hash: taskHash(next), etag: e.etag ?? '' })
      }
      continue
    }
    // a new event from Google; skip ones that are already over
    if ((f.dueDate ?? '') < ref) continue
    const t: Task = { id: randomUUID(), ...f, priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: ref, source: 'google' }
    tasks.set(t.id, t)
    save.push({ task_id: t.id, event_id: e.id, origin: 'google', hash: taskHash(t), etag: e.etag ?? '' })
    pulled++
  }
  // Google events that are over: mark their tasks done so they never show as overdue
  for (const l of links) {
    const t = tasks.get(l.task_id)
    if (l.origin === 'google' && t?.status === 'active' && t.dueDate && t.dueDate < ref) {
      tasks.set(t.id, { ...t, status: 'done', history: [{ id: randomUUID(), dueDate: t.dueDate, doneDate: t.dueDate }, ...t.history] })
      drop.push(l.task_id)
      pulled++
    }
  }
  const order = st.tasks.map((t) => t.id)
  const fresh = [...tasks.values()].filter((t) => !order.includes(t.id))
  return { tasks: [...fresh, ...order.map((id) => tasks.get(id)!)], save, drop, pulled }
}

export async function syncUser(q: Query, userId: string, now = new Date()): Promise<SyncResult> {
  const rows = await q(`select * from google_accounts where user_id = $1`, [userId])
  if (!rows.length) throw new GoogleError(404, 'Google Calendar is not connected.')
  const a = rows[0] as unknown as Acct
  try {
    const token = await accessToken(q, a)
    const events = await listEvents(token, a.calendar_id, new Date(now.getTime() - 86_400_000), new Date(now.getTime() + 60 * 86_400_000))
    const res: SyncResult = { pulled: 0, pushed: 0, removed: 0, changed: false }

    // 1. pull, committing the data document with a revision check (retry if the app saved meanwhile)
    let st: State | null = null
    let tz = 'Asia/Kolkata'
    for (let attempt = 0; attempt < 4 && !st; attempt++) {
      const cur = await q(`select data, rev from user_state where user_id = $1`, [userId])
      if (!cur.length) return res
      const doc = normalize(cur[0].data as State)
      tz = doc.settings.timezone || tz
      const links = await linkRows(q, userId)
      const p = applyPull(doc, events, links, tz, localNow(now, tz).date)
      if (p.pulled) {
        const next = { ...doc, tasks: p.tasks }
        const up = await q(`update user_state set data = $2::jsonb, rev = rev + 1, updated_at = now() where user_id = $1 and rev = $3 returning rev`, [userId, JSON.stringify(next), cur[0].rev])
        if (!up.length) continue
        res.rev = Number(up[0].rev)
        res.changed = true
        st = next
      } else st = doc
      for (const l of p.save) await saveLink(q, userId, l)
      for (const id of p.drop) await dropLink(q, userId, id)
      res.pulled = p.pulled
    }
    if (!st) throw new GoogleError(409, 'Your data kept changing; sync will try again shortly.')

    // 2. push
    const cal = `/calendars/${encodeURIComponent(a.calendar_id)}/events`
    const links = new Map((await linkRows(q, userId)).map((l) => [l.task_id, l]))
    const dflt = st.settings.defaultDurationMin ?? 60
    const oldest = addDays(localNow(now, tz).date, -1)
    let ops = 0
    for (const t of st.tasks) {
      if (ops >= 200) break
      const link = links.get(t.id)
      const pushable = t.status === 'active' && !!t.dueDate && (!!t.dueTime || !!link) && (!!link || t.dueDate >= oldest || !!rrule(t))
      if (!pushable) {
        if (!link) continue
        // done tasks keep their event; archived ones, or ones whose time was removed, lose it
        if (t.status === 'archived' || (t.status === 'active' && link.origin === 'app')) {
          await gcall(await accessToken(q, a), 'DELETE', `${cal}/${encodeURIComponent(link.event_id)}`).catch((e) => { if (![404, 410].includes((e as GoogleError).status)) throw e })
          res.removed++
        }
        await dropLink(q, userId, t.id)
        links.delete(t.id)
        ops++
        continue
      }
      const h = taskHash(t)
      if (link && link.hash === h) continue
      const body = toEvent(t, tz, dflt)
      if (link?.origin === 'google') delete body.recurrence
      try {
        const ev = link
          ? await gcall<GEvent>(await accessToken(q, a), 'PATCH', `${cal}/${encodeURIComponent(link.event_id)}`, body)
          : await gcall<GEvent>(await accessToken(q, a), 'POST', cal, body)
        await saveLink(q, userId, { task_id: t.id, event_id: ev.id, origin: link?.origin ?? 'app', hash: h, etag: ev.etag ?? '' })
        res.pushed++
      } catch (e) {
        if (link && [404, 410].includes((e as GoogleError).status)) { await dropLink(q, userId, t.id); links.delete(t.id) } else throw e
      }
      ops++
    }
    // tasks deleted in Remember: delete their events
    const ids = new Set(st.tasks.map((t) => t.id))
    for (const l of links.values()) {
      if (ids.has(l.task_id) || ops >= 200) continue
      await gcall(await accessToken(q, a), 'DELETE', `${cal}/${encodeURIComponent(l.event_id)}`).catch((e) => { if (![404, 410].includes((e as GoogleError).status)) throw e })
      await dropLink(q, userId, l.task_id)
      res.removed++
      ops++
    }
    await q(`update google_accounts set last_sync = now(), last_error = null where user_id = $1`, [userId])
    return res
  } catch (e) {
    await q(`update google_accounts set last_sync = now(), last_error = $2 where user_id = $1`, [userId, (e as Error).message.slice(0, 300)])
    throw e
  }
}

export type { Row }
