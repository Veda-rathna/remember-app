// Two-way Google Calendar sync for one user.
//  - Pull: events in a window (yesterday .. +60 days) become tasks (source 'google'); changes in
//    Google update those tasks unless the task was also changed in Lifora (then Lifora wins).
//  - Push: timed tasks from Lifora become events (repeating tasks as repeating events); edits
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
// calendar.events: read the main calendar and change events Lifora made there.
// calendar.app.created: make and fill the separate "Lifora" calendar.
export const APP_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
export const SCOPES = `openid email https://www.googleapis.com/auth/calendar.events ${APP_SCOPE}`
export const APP_CALENDAR = 'Lifora'
const APP_CALENDAR_DESC = 'Tasks from the Lifora app. Delete this calendar to remove them all from Google.'
/** Names the app calendar had before (the app was called Remember). Such a calendar is renamed once it is used again. */
const OLD_APP_CALENDARS = ['Remember']
/** More new events than this in one sync pauses sync and asks the person first. */
export const BULK_LIMIT = 20

declare global {
  // eslint-disable-next-line no-var
  var __liforaFetch: typeof fetch | undefined
}
const http = (...a: Parameters<typeof fetch>) => (globalThis.__liforaFetch ?? fetch)(...a)

export function googleConfig() {
  const id = process.env.GOOGLE_CLIENT_ID, secret = process.env.GOOGLE_CLIENT_SECRET
  return id && secret ? { id, secret } : null
}

export class GoogleError extends Error { constructor(public status: number, message: string) { super(message) } }

export interface Acct { user_id: string; refresh_token: string; access_token: string; expires_at: number; calendar_id: string; app_calendar: string; mode: 'review' | 'on' | 'paused'; allow_new: number; scope: string }
export interface Link { task_id: string; event_id: string; origin: 'app' | 'google'; hash: string; etag: string; cal: string }
export interface GEvent {
  id: string; cal?: string; etag?: string; status?: string; summary?: string; description?: string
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

const enc = encodeURIComponent
const evPath = (cal: string, id?: string) => `/calendars/${enc(cal)}/events${id ? `/${enc(id)}` : ''}`
const gone = (e: unknown) => [404, 410].includes((e as GoogleError).status)

async function listEvents(token: string, cal: string, from: Date, to: Date, single = true): Promise<GEvent[]> {
  const out: GEvent[] = []
  let page: string | undefined
  for (let i = 0; i < 20; i++) {
    const qs = new URLSearchParams({ singleEvents: String(single), showDeleted: String(single), maxResults: '250', timeMin: from.toISOString(), timeMax: to.toISOString() })
    if (page) qs.set('pageToken', page)
    const r = await gcall<{ items?: GEvent[]; nextPageToken?: string }>(token, 'GET', `${evPath(cal)}?${qs}`)
    out.push(...(r.items ?? []).map((e) => ({ ...e, cal })))
    page = r.nextPageToken
    if (!page) break
  }
  return out
}

export const hasAppScope = (a: Pick<Acct, 'scope'>) => a.scope.split(/\s+/).includes(APP_SCOPE)

/** The separate "Lifora" calendar: reuse it, or make it (needs the app-calendar permission). */
async function appCalendar(q: Query, a: Acct, token: string, create: boolean): Promise<string> {
  if (a.app_calendar) {
    try {
      const cal = await gcall<{ summary?: string }>(token, 'GET', `/calendars/${enc(a.app_calendar)}`)
      // made under the old app name: give it the new one (a name the person chose themselves is left alone).
      // Not in a preview, which writes nothing.
      if (create && cal.summary && OLD_APP_CALENDARS.includes(cal.summary))
        await gcall(token, 'PATCH', `/calendars/${enc(a.app_calendar)}`, { summary: APP_CALENDAR, description: APP_CALENDAR_DESC }).catch(() => {})
      return a.app_calendar
    } catch (e) { if (!gone(e)) throw e }
  }
  if (!create) return ''
  if (!hasAppScope(a)) throw new GoogleError(403, 'Connect Google Calendar again to allow the separate Lifora calendar.')
  const tz = 'Asia/Kolkata'
  const c = await gcall<{ id: string }>(token, 'POST', '/calendars', { summary: APP_CALENDAR, description: APP_CALENDAR_DESC, timeZone: tz })
  a.app_calendar = c.id
  await q(`update google_accounts set app_calendar = $2 where user_id = $1`, [a.user_id, c.id])
  return c.id
}

const linkRows = async (q: Query, userId: string) =>
  (await q(`select task_id, event_id, origin, hash, etag, cal from gcal_links where user_id = $1`, [userId])) as unknown as Link[]
const saveLink = (q: Query, userId: string, l: Link) =>
  q(`insert into gcal_links (user_id, task_id, event_id, origin, hash, etag, cal) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (user_id, task_id) do update set event_id = excluded.event_id, origin = excluded.origin, hash = excluded.hash, etag = excluded.etag, cal = excluded.cal`,
    [userId, l.task_id, l.event_id, l.origin, l.hash, l.etag, l.cal])
const dropLink = (q: Query, userId: string, taskId: string) => q(`delete from gcal_links where user_id = $1 and task_id = $2`, [userId, taskId])

export interface SyncResult { pulled: number; pushed: number; removed: number; changed: boolean; rev?: number; paused?: string }

/** Pull step: pure apart from reading. Returns the new task list, the link changes, and what to undo. */
export function applyPull(st: State, events: GEvent[], links: Link[], tz: string, ref: string, mainCal = 'primary') {
  const tasks = new Map(st.tasks.map((t) => [t.id, t]))
  const byEvent = new Map(links.map((l) => [l.event_id, l]))
  const save: Link[] = []
  const drop: string[] = []
  const before = new Map<string, Task>()
  const added: string[] = []
  const set = (t: Task) => { if (!before.has(t.id) && !added.includes(t.id)) { const old = st.tasks.find((x) => x.id === t.id); if (old) before.set(t.id, old) } tasks.set(t.id, t) }
  let pulled = 0
  for (const e of events) {
    const cal = e.cal ?? mainCal
    if (e.recurringEventId && byEvent.has(e.recurringEventId)) continue // an instance of a series Lifora created
    const mine = e.extendedProperties?.private?.rememberTask
    let link = byEvent.get(e.id)
    if (!link && mine) {
      if (e.recurringEventId || e.status === 'cancelled') continue
      const t = tasks.get(mine)
      if (t) { link = { task_id: t.id, event_id: e.id, origin: 'app', hash: taskHash(t), etag: e.etag ?? '', cal }; save.push(link); byEvent.set(e.id, link) }
      continue
    }
    if (e.status === 'cancelled') {
      if (!link) continue
      const t = tasks.get(link.task_id)
      // deleted in Google: archive (not delete) so nothing is lost by mistake
      if (t && t.status === 'active') { set({ ...t, status: 'archived' }); pulled++ }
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
        if (taskHash(next) !== link.hash) { set(next); pulled++ }
        save.push({ ...link, hash: taskHash(next), etag: e.etag ?? '', cal })
      }
      continue
    }
    // a new event from Google; skip ones that are already over
    if ((f.dueDate ?? '') < ref) continue
    const t: Task = { id: randomUUID(), ...f, priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: ref, source: 'google' }
    tasks.set(t.id, t)
    added.push(t.id)
    save.push({ task_id: t.id, event_id: e.id, origin: 'google', hash: taskHash(t), etag: e.etag ?? '', cal })
    pulled++
  }
  // Google events that are over: mark their tasks done so they never show as overdue
  for (const l of links) {
    const t = tasks.get(l.task_id)
    if (l.origin === 'google' && t?.status === 'active' && t.dueDate && t.dueDate < ref) {
      set({ ...t, status: 'done', history: [{ id: randomUUID(), dueDate: t.dueDate, doneDate: t.dueDate }, ...t.history] })
      drop.push(l.task_id)
      pulled++
    }
  }
  const order = st.tasks.map((t) => t.id)
  const fresh = [...tasks.values()].filter((t) => !order.includes(t.id))
  return { tasks: [...fresh, ...order.map((id) => tasks.get(id)!)], save, drop, pulled, added, before: [...before.values()] }
}

export type PushOp =
  | { k: 'create'; task: Task; body: Record<string, unknown> }
  | { k: 'patch'; task: Task; link: Link; body: Record<string, unknown> }
  | { k: 'move'; task: Task; link: Link; body: Record<string, unknown> }
  | { k: 'delete'; link: Link; title: string; archive: boolean }
  | { k: 'unlink'; link: Link }

/** Push step as a plan, so it can be shown before anything is changed. */
export function planPush(st: State, links: Link[], tz: string, today: string, appCal: string): PushOp[] {
  const byTask = new Map(links.map((l) => [l.task_id, l]))
  const dflt = st.settings.defaultDurationMin ?? 60
  const oldest = addDays(today, -1)
  const ops: PushOp[] = []
  for (const t of st.tasks) {
    const link = byTask.get(t.id)
    byTask.delete(t.id)
    const pushable = !t.sample && t.status === 'active' && !!t.dueDate && (!!t.dueTime || !!link) && (!!link || t.dueDate >= oldest || !!rrule(t))
    if (!pushable) {
      if (!link) continue
      // done tasks keep their event; archived or sample ones, or ones whose time was removed, lose it
      if (t.status === 'archived' || t.sample || (t.status === 'active' && link.origin === 'app')) ops.push({ k: 'delete', link, title: t.title, archive: false })
      else ops.push({ k: 'unlink', link })
      continue
    }
    const body = toEvent(t, tz, dflt)
    if (link?.origin === 'google') delete body.recurrence
    // events Lifora made in the main calendar (before the separate calendar existed) move over
    if (link && link.origin === 'app' && appCal && link.cal !== appCal) { ops.push({ k: 'move', task: t, link, body }); continue }
    const h = taskHash(t)
    if (link && link.hash === h) continue
    ops.push(link ? { k: 'patch', task: t, link, body } : { k: 'create', task: t, body })
  }
  // tasks deleted in Lifora: delete their events
  for (const l of byTask.values()) ops.push({ k: 'delete', link: l, title: '', archive: false })
  return ops
}

const pickEvent = (e?: GEvent) => e && ({ summary: e.summary, description: e.description, start: e.start, end: e.end, recurrence: e.recurrence, extendedProperties: e.extendedProperties })

interface Journal {
  google: ({ t: 'created'; cal: string; id: string } | { t: 'patched'; cal: string; id: string; before?: ReturnType<typeof pickEvent> } | { t: 'deleted'; cal: string; before?: ReturnType<typeof pickEvent> })[]
  added: string[]
  before: Task[]
}

async function loadAccount(q: Query, userId: string): Promise<Acct> {
  const rows = await q(`select * from google_accounts where user_id = $1`, [userId])
  if (!rows.length) throw new GoogleError(404, 'Google Calendar is not connected.')
  return rows[0] as unknown as Acct
}

export interface Preview {
  toGoogle: { create: number; update: number; remove: number; move: number; titles: string[] }
  fromGoogle: { add: number; update: number; titles: string[] }
  calendar: string; needsReconnect: boolean
}

/** Sync one user. With preview, nothing is written anywhere: it reports what a sync would do. */
export async function syncUser(q: Query, userId: string, now = new Date(), opts: { preview?: boolean } = {}): Promise<SyncResult & { preview?: Preview }> {
  const a = await loadAccount(q, userId)
  const preview = !!opts.preview
  if (!preview && a.mode !== 'on') throw new GoogleError(423, a.mode === 'paused' ? 'Google sync is paused.' : 'Check the first sync in Settings before it starts.')
  try {
    const token = await accessToken(q, a)
    const appCal = await appCalendar(q, a, token, !preview)
    const from = new Date(now.getTime() - 86_400_000), to = new Date(now.getTime() + 60 * 86_400_000)
    const events = [...await listEvents(token, a.calendar_id, from, to), ...(appCal ? await listEvents(token, appCal, from, to) : [])]
    const byId = new Map(events.map((e) => [e.id, e]))
    const res: SyncResult = { pulled: 0, pushed: 0, removed: 0, changed: false }
    const journal: Journal = { google: [], added: [], before: [] }

    // 1. pull, committing the data document with a revision check (retry if the app saved meanwhile)
    let st: State | null = null
    let tz = 'Asia/Kolkata'
    let pullInfo = { add: 0, update: 0, titles: [] as string[] }
    let virtualLinks: Link[] | null = null
    for (let attempt = 0; attempt < 4 && !st; attempt++) {
      const cur = await q(`select data, rev from user_state where user_id = $1`, [userId])
      if (!cur.length) return res
      const doc = normalize(cur[0].data as State)
      tz = doc.settings.timezone || tz
      const links = await linkRows(q, userId)
      const p = applyPull(doc, events, links, tz, localNow(now, tz).date, a.calendar_id)
      pullInfo = { add: p.added.length, update: p.pulled - p.added.length, titles: p.tasks.filter((t) => p.added.includes(t.id)).map((t) => t.title) }
      if (preview) {
        // links the pull would store, so pulled events don't look like new ones to send back
        const m = new Map(links.map((l) => [l.task_id, l]))
        for (const l of p.save) m.set(l.task_id, l)
        for (const id of p.drop) m.delete(id)
        virtualLinks = [...m.values()]
        st = { ...doc, tasks: p.tasks }
        break
      }
      if (p.pulled) {
        const next = { ...doc, tasks: p.tasks }
        const up = await q(`update user_state set data = $2::jsonb, rev = rev + 1, updated_at = now() where user_id = $1 and rev = $3 returning rev`, [userId, JSON.stringify(next), cur[0].rev])
        if (!up.length) continue
        res.rev = Number(up[0].rev)
        res.changed = true
        st = next
        journal.added = p.added
        journal.before = p.before
      } else st = doc
      for (const l of p.save) await saveLink(q, userId, l)
      for (const id of p.drop) await dropLink(q, userId, id)
      res.pulled = p.pulled
    }
    if (!st) throw new GoogleError(409, 'Your data kept changing; sync will try again shortly.')

    // 2. push, planned first
    const links = virtualLinks ?? await linkRows(q, userId)
    const ops = planPush(st, links, tz, localNow(now, tz).date, appCal || (preview ? 'new' : ''))
    const creates = ops.filter((o) => o.k === 'create').length
    if (preview) {
      const n = (k: PushOp['k']) => ops.filter((o) => o.k === k).length
      return { ...res, preview: {
        toGoogle: { create: creates, update: n('patch'), remove: n('delete'), move: n('move'), titles: ops.flatMap((o) => (o.k === 'create' ? [o.task.title] : [])) },
        fromGoogle: pullInfo, calendar: APP_CALENDAR, needsReconnect: !hasAppScope(a),
      } }
    }
    // failsafe: a sudden batch of new events stops and waits for the person
    if (creates > Math.max(BULK_LIMIT, a.allow_new)) {
      const msg = `Paused: this sync would add ${creates} new events to Google at once. Check it in Settings.`
      await q(`update google_accounts set mode = 'review', last_sync = now(), last_error = $2 where user_id = $1`, [userId, msg])
      await writeJournal(q, userId, res, journal)
      return { ...res, paused: msg }
    }
    let count = 0
    for (const o of ops) {
      if (count++ >= 200) break
      if (o.k === 'unlink') { await dropLink(q, userId, o.link.task_id); continue }
      if (o.k === 'delete' || o.k === 'move') {
        await gcall(await accessToken(q, a), 'DELETE', evPath(o.link.cal, o.link.event_id)).then(
          () => journal.google.push({ t: 'deleted', cal: o.link.cal, before: pickEvent(byId.get(o.link.event_id)) }),
          (e) => { if (!gone(e)) throw e })
        await dropLink(q, userId, o.link.task_id)
        if (o.k === 'delete') { res.removed++; continue }
      }
      const h = taskHash(o.task)
      try {
        if (o.k === 'patch') {
          const ev = await gcall<GEvent>(await accessToken(q, a), 'PATCH', evPath(o.link.cal, o.link.event_id), o.body)
          journal.google.push({ t: 'patched', cal: o.link.cal, id: ev.id, before: pickEvent(byId.get(o.link.event_id)) })
          await saveLink(q, userId, { ...o.link, hash: h, etag: ev.etag ?? '' })
        } else {
          const ev = await gcall<GEvent>(await accessToken(q, a), 'POST', evPath(appCal), o.body)
          journal.google.push({ t: 'created', cal: appCal, id: ev.id })
          await saveLink(q, userId, { task_id: o.task.id, event_id: ev.id, origin: 'app', hash: h, etag: ev.etag ?? '', cal: appCal })
        }
        res.pushed++
      } catch (e) {
        if (o.k === 'patch' && gone(e)) await dropLink(q, userId, o.task.id); else throw e
      }
    }
    await writeJournal(q, userId, res, journal)
    await q(`update google_accounts set last_sync = now(), last_error = null, allow_new = 0 where user_id = $1`, [userId])
    return res
  } catch (e) {
    if (!preview) await q(`update google_accounts set last_sync = now(), last_error = $2 where user_id = $1`, [userId, (e as Error).message.slice(0, 300)])
    throw e
  }
}

async function writeJournal(q: Query, userId: string, res: SyncResult, j: Journal) {
  if (!j.google.length && !j.added.length && !j.before.length) return
  await q(`insert into gcal_journal (user_id, summary, ops) values ($1, $2::jsonb, $3::jsonb)`,
    [userId, JSON.stringify({ pulled: res.pulled, pushed: res.pushed, removed: res.removed }), JSON.stringify(j)])
  await q(`delete from gcal_journal where user_id = $1 and id not in (select id from gcal_journal where user_id = $1 order by id desc limit 20)`, [userId])
}

export async function lastJournal(q: Query, userId: string) {
  const r = await q(`select id, at, summary, undone from gcal_journal where user_id = $1 order by id desc limit 1`, [userId])
  return r[0] ? { id: Number(r[0].id), at: r[0].at as string, summary: r[0].summary as SyncResult, undone: !!r[0].undone } : null
}

/** Take back the newest sync that changed something, in Google and in Lifora, then pause sync. */
export async function undoLast(q: Query, userId: string) {
  const a = await loadAccount(q, userId)
  const rows = await q(`select id, ops from gcal_journal where user_id = $1 and not undone order by id desc limit 1`, [userId])
  if (!rows.length) throw new GoogleError(404, 'There is no sync to undo.')
  const j = rows[0].ops as Journal
  // pause first so a scheduled sync can't redo it meanwhile
  await q(`update google_accounts set mode = 'paused' where user_id = $1`, [userId])
  const token = await accessToken(q, a)
  let google = 0
  for (const op of [...j.google].reverse()) {
    try {
      if (op.t === 'created') { await gcall(token, 'DELETE', evPath(op.cal, op.id)); await q(`delete from gcal_links where user_id = $1 and event_id = $2`, [userId, op.id]) }
      else if (op.t === 'patched' && op.before) await gcall(token, 'PATCH', evPath(op.cal, op.id), op.before)
      else if (op.t === 'deleted' && op.before) await gcall(token, 'POST', evPath(op.cal), op.before)
      else continue
      google++
    } catch (e) { if (!gone(e)) throw e }
  }
  let local = 0
  if (j.added.length || j.before.length) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const cur = await q(`select data, rev from user_state where user_id = $1`, [userId])
      if (!cur.length) break
      const doc = normalize(cur[0].data as State)
      const back = new Map(j.before.map((t) => [t.id, t]))
      const tasks = doc.tasks.filter((t) => !j.added.includes(t.id)).map((t) => back.get(t.id) ?? t)
      local = doc.tasks.length - tasks.length + j.before.length
      const up = await q(`update user_state set data = $2::jsonb, rev = rev + 1, updated_at = now() where user_id = $1 and rev = $3 returning rev`, [userId, JSON.stringify({ ...doc, tasks }), cur[0].rev])
      if (up.length) break
    }
    if (j.added.length) await q(`delete from gcal_links where user_id = $1 and task_id = any($2::text[])`, [userId, j.added])
  }
  await q(`update gcal_journal set undone = true where id = $1`, [rows[0].id])
  return { google, local }
}

/** Remove every event Lifora put in Google, wherever it is; optionally drop the Google copies from Lifora too. */
export async function removeAll(q: Query, userId: string, opts: { tasks?: boolean } = {}, now = new Date()) {
  const a = await loadAccount(q, userId)
  await q(`update google_accounts set mode = 'review' where user_id = $1`, [userId])
  const token = await accessToken(q, a)
  let removed = 0
  const del = async (cal: string, id: string) => { try { await gcall(token, 'DELETE', evPath(cal, id)); removed++ } catch (e) { if (!gone(e)) throw e } }
  const links = await linkRows(q, userId)
  for (const l of links) if (l.origin === 'app') await del(l.cal, l.event_id)
  // also find strays (e.g. from an earlier connection): every event Lifora makes carries a private tag
  const from = new Date(now.getTime() - 400 * 86_400_000), to = new Date(now.getTime() + 800 * 86_400_000)
  const seen = new Set(links.map((l) => l.event_id))
  for (const e of await listEvents(token, a.calendar_id, from, to, false)) {
    if (e.extendedProperties?.private?.rememberTask && e.status !== 'cancelled' && !seen.has(e.id)) await del(a.calendar_id, e.id)
  }
  if (a.app_calendar) {
    try { await gcall(token, 'DELETE', `/calendars/${enc(a.app_calendar)}`) } catch (e) { if (!gone(e)) throw e }
    await q(`update google_accounts set app_calendar = '' where user_id = $1`, [userId])
  }
  await q(`delete from gcal_links where user_id = $1 and origin = 'app'`, [userId])
  let tasks = 0
  if (opts.tasks) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const cur = await q(`select data, rev from user_state where user_id = $1`, [userId])
      if (!cur.length) break
      const doc = normalize(cur[0].data as State)
      const keep = doc.tasks.filter((t) => t.source !== 'google')
      tasks = doc.tasks.length - keep.length
      const up = await q(`update user_state set data = $2::jsonb, rev = rev + 1, updated_at = now() where user_id = $1 and rev = $3 returning rev`, [userId, JSON.stringify({ ...doc, tasks: keep }), cur[0].rev])
      if (up.length) break
    }
    await q(`delete from gcal_links where user_id = $1`, [userId])
  }
  await q(`update google_accounts set last_error = null where user_id = $1`, [userId])
  return { removed, tasks }
}

export type { Row }
