// Push notifications, the 15-minute schedule, Google Calendar sync and attachments, against PGlite
// with Google and the push service replaced by fakes.
import { beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import * as signup from '../api/auth/signup'
import * as state from '../api/state'
import * as push from '../api/push/[action]'
import * as google from '../api/google/[action]'
import * as cron from '../api/cron'
import * as files from '../api/attachments'
import { duePushes, localNow } from '../api/_lib/notify'
import { applyPull, fromEvent, planPush, rrule, taskHash, toEvent, type GEvent } from '../api/_lib/gcal'
import { db } from '../api/_lib/db'
import { emptyState } from '../src/lib/state'
import type { State, Task } from '../src/lib/types'

const sentPushes: { endpoint: string; body: { title: string; body: string } }[] = []
beforeAll(async () => {
  const pg = new PGlite()
  globalThis.__liforaQuery = async (text, params = []) => (await pg.query(text, params)).rows as Record<string, unknown>[]
  globalThis.__liforaPushSend = async (s, body) => {
    if (s.endpoint.includes('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 })
    sentPushes.push({ endpoint: s.endpoint, body: JSON.parse(body) })
    return { statusCode: 201 }
  }
})

const req = (method: string, path: string, body?: unknown, cookie = '', headers: Record<string, string> = {}) =>
  new Request(`http://x${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie, ...headers }, body: body ? JSON.stringify(body) : undefined })
const cookieOf = (r: Response) => (r.headers.get('set-cookie') || '').split(';')[0]
const task = (p: Partial<Task>): Task => ({ id: 't' + Math.random(), title: 'x', priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: '2026-12-01', ...p })

let me = ''
let userId = ''
async function saveState(s: State) {
  const cur = await (await state.GET(req('GET', '/api/state', undefined, me))).json()
  const r = await state.PUT(req('PUT', '/api/state', { data: s, baseRev: cur.rev }, me))
  expect(r.status).toBe(200)
}

describe('push notifications', () => {
  it('serves a public key and stores subscriptions per device', async () => {
    const r = await signup.POST(req('POST', '/api/auth/signup', { email: 'push@example.com', password: 'secret123' }))
    me = cookieOf(r)
    userId = (await r.json()).user.id
    const key = await (await push.GET(req('GET', '/api/push/key'))).json()
    expect(key.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/)
    expect((await push.GET(req('GET', '/api/push/key'))).status).toBe(200)
    const sub = (endpoint: string) => ({ subscription: { endpoint, keys: { p256dh: 'p', auth: 'a' } } })
    expect((await push.POST(req('POST', '/api/push/subscribe', sub('https://push.example/phone'), me))).status).toBe(200)
    const two = await (await push.POST(req('POST', '/api/push/subscribe', sub('https://push.example/gone'), me))).json()
    expect(two.devices).toBe(2)
    expect((await push.POST(req('POST', '/api/push/subscribe', sub('http://insecure'), me))).status).toBe(400)
    expect((await push.POST(req('POST', '/api/push/subscribe', sub('https://push.example/x')))).status).toBe(401)
  })

  it('sends a test push and drops devices the browser removed', async () => {
    const r = await (await push.POST(req('POST', '/api/push/test', {}, me))).json()
    expect(r.sent).toBe(1)
    const left = await (await db())(`select endpoint from push_subs`)
    expect(left.map((x) => x.endpoint)).toEqual(['https://push.example/phone'])
  })

  it('the schedule sends due alerts once, in the user time zone', async () => {
    const s = emptyState()
    s.settings.timezone = 'Asia/Kolkata'
    s.settings.briefMorning = '07:30'
    s.tasks = [task({ title: 'Site visit', dueDate: '2026-12-15', dueTime: '10:00', durationMin: 60 })]
    await saveState(s)
    sentPushes.length = 0
    // 09:50 IST = 04:20 UTC on 15 Dec
    const realNow = Date.now
    Date.now = () => Date.parse('2026-12-15T04:20:00Z')
    const RealDate = Date
    globalThis.Date = class extends RealDate { constructor(...a: unknown[]) { super(...((a.length ? a : [RealDate.now()]) as [number])) } static now = Date.now } as DateConstructor
    try {
      const unauth = await cron.GET(req('GET', '/api/cron'))
      expect(unauth.status).toBe(401)
      const r = await (await cron.GET(req('GET', '/api/cron', undefined, '', { 'ce-type': 'com.vercel.schedule.v1beta' }))).json()
      expect(r.users).toBe(1)
      const titles = sentPushes.map((p) => p.body.title)
      expect(titles).toContain('Site visit')
      expect(titles).toContain('Your day')
      const again = await (await cron.GET(req('GET', '/api/cron', undefined, '', { 'ce-type': 'com.vercel.schedule.v1beta' }))).json()
      expect(again.sent).toBe(0)
    } finally { globalThis.Date = RealDate; Date.now = realNow }
  })
})

describe('due pushes', () => {
  const s = emptyState()
  s.settings.timezone = 'Asia/Kolkata'
  s.tasks = [task({ id: 'a', title: 'Call bank', dueDate: '2026-12-15' }), task({ id: 'b', title: 'Pay rent', dueDate: '2026-12-15' }),
    task({ id: 'c', title: 'Renew licence', dueDate: '2026-12-15' }), task({ id: 'd', title: 'Buy cement', dueDate: '2026-12-15' })]
  it('converts to local time', () => {
    expect(localNow(new Date('2026-12-14T20:00:00Z'), 'Asia/Kolkata')).toEqual({ date: '2026-12-15', min: 90 })
  })
  it('stays quiet at night and bundles many reminders', () => {
    expect(duePushes(s, new Date('2026-12-14T20:00:00Z'), new Set())).toHaveLength(0) // 01:30 IST
    s.settings.briefMorning = ''
    const due = duePushes(s, new Date('2026-12-15T03:00:00Z'), new Set()) // 08:30 IST
    expect(due.filter((d) => !d.silent).map((d) => d.title)).toEqual(['Call bank', 'Pay rent', '2 more reminders'])
  })
  it('reminds shortly before a timed habit, not once it is done', () => {
    const h = emptyState()
    h.settings.timezone = 'Asia/Kolkata'
    h.settings.briefMorning = ''
    h.habits = [{ id: 'walk', name: 'Morning walk', color: '#fff', target: 1, log: {}, createdAt: '2026-12-01', time: '06:30' }]
    const at = new Date('2026-12-15T00:50:00Z') // 06:20 IST
    const due = duePushes(h, at, new Set()).find((d) => d.title === 'Morning walk')
    expect(due).toMatchObject({ body: 'Habit · Starts at 6:30 AM', url: '/?tab=track&focus=walk' })
    h.habits[0].log = { '2026-12-15': 1 }
    expect(duePushes(h, at, new Set()).find((d) => d.title === 'Morning walk')).toBeUndefined()
  })
  it('sends the evening nudge only when something is left', () => {
    s.settings.briefEvening = '20:30'
    const at = new Date('2026-12-15T15:05:00Z') // 20:35 IST
    expect(duePushes(s, at, new Set()).find((d) => d.key === 'eve:2026-12-15')?.title).toBe("What's left today")
  })
})

describe('google calendar mapping', () => {
  it('maps tasks to events and back', () => {
    const t = task({ id: 'x', title: 'Gym', dueDate: '2026-12-15', dueTime: '23:30', durationMin: 60, recurrence: { every: 1, unit: 'day', anchor: 'schedule', weekdays: [1, 3] } })
    const e = toEvent(t, 'Asia/Kolkata') as { start: { dateTime: string }; end: { dateTime: string }; recurrence: string[] }
    expect(e.start.dateTime).toBe('2026-12-15T23:30:00')
    expect(e.end.dateTime).toBe('2026-12-16T00:30:00')
    expect(e.recurrence).toEqual(['RRULE:FREQ=WEEKLY;BYDAY=MO,WE'])
    expect(rrule(task({ recurrence: { every: 3, unit: 'day', anchor: 'completion' } }))).toBeUndefined()
    expect(fromEvent({ id: 'e', summary: 'Call', start: { dateTime: '2026-12-15T04:30:00Z' }, end: { dateTime: '2026-12-15T05:15:00Z' } }, 'Asia/Kolkata'))
      .toMatchObject({ dueDate: '2026-12-15', dueTime: '10:00', durationMin: 45 })
    // finishing a repeating task moves its date but must not move the Google series
    expect(taskHash({ ...t, dueDate: '2026-12-17' })).toBe(taskHash(t))
  })

  it('pulls new events, applies remote edits, keeps local edits, archives deletions', () => {
    const s = emptyState()
    const mine = task({ id: 'm', title: 'Mine', dueDate: '2026-12-16', dueTime: '09:00' })
    const g1 = task({ id: 'g1', title: 'Old name', dueDate: '2026-12-16', dueTime: '11:00', durationMin: 30, source: 'google' })
    const g2 = task({ id: 'g2', title: 'Edited here', dueDate: '2026-12-17', dueTime: '11:00', source: 'google' })
    const g3 = task({ id: 'g3', title: 'Will be deleted', dueDate: '2026-12-18', source: 'google' })
    s.tasks = [mine, g1, g2, g3]
    const links = [
      { task_id: 'g1', event_id: 'e1', origin: 'google' as const, hash: taskHash(g1), etag: '1', cal: 'primary' },
      { task_id: 'g2', event_id: 'e2', origin: 'google' as const, hash: 'stale', etag: '1', cal: 'primary' },
      { task_id: 'g3', event_id: 'e3', origin: 'google' as const, hash: taskHash(g3), etag: '1', cal: 'primary' },
    ]
    const ev = (id: string, summary: string, dt: string, etag = '2', extra: Partial<GEvent> = {}): GEvent => ({ id, etag, summary, start: { dateTime: dt }, end: { dateTime: dt.replace(/T(\d\d)/, (_, h) => `T${String(+h + 1).padStart(2, '0')}`) }, ...extra })
    const events = [
      ev('e1', 'New name', '2026-12-16T06:30:00Z'),
      ev('e2', 'Remote edit', '2026-12-17T06:30:00Z'),
      { id: 'e3', status: 'cancelled' },
      ev('e4', 'Dentist', '2026-12-19T05:00:00Z'),
      ev('e5', 'Yesterday', '2026-12-13T05:00:00Z'),
      ev('em', 'Mine', '2026-12-16T03:30:00Z', '1', { extendedProperties: { private: { rememberTask: 'm' } } }),
    ]
    const p = applyPull(s, events, links, 'Asia/Kolkata', '2026-12-15')
    const by = new Map(p.tasks.map((t) => [t.title, t]))
    expect(by.get('New name')).toMatchObject({ id: 'g1', dueTime: '12:00', durationMin: 60 })
    expect(by.get('Edited here')).toBeTruthy() // changed in Lifora too: Lifora wins
    expect(by.get('Will be deleted')?.status).toBe('archived')
    expect(by.get('Dentist')).toMatchObject({ source: 'google', dueDate: '2026-12-19', dueTime: '10:30' })
    expect(by.has('Yesterday')).toBe(false)
    expect(p.save.find((l) => l.event_id === 'em')).toMatchObject({ task_id: 'm', origin: 'app' })
    expect(p.drop).toEqual(['g3'])
    expect(p.added).toHaveLength(1)
    expect(p.before.map((t) => t.id).sort()).toEqual(['g1', 'g3'])
  })
  it('never plans sample tasks for Google and moves old main-calendar events to the Lifora calendar', () => {
    const s = emptyState()
    const a = task({ id: 'a', title: 'Real', dueDate: '2026-12-16', dueTime: '09:00' })
    const smp = task({ id: 's', title: 'Sample', dueDate: '2026-12-16', dueTime: '10:00', sample: true })
    const old = task({ id: 'o', title: 'Old push', dueDate: '2026-12-17', dueTime: '10:00' })
    const smpOld = task({ id: 's2', title: 'Sample pushed before', dueDate: '2026-12-17', dueTime: '11:00', sample: true })
    s.tasks = [a, smp, old, smpOld]
    const links = [
      { task_id: 'o', event_id: 'eo', origin: 'app' as const, hash: taskHash(old), etag: '1', cal: 'primary' },
      { task_id: 's2', event_id: 'es', origin: 'app' as const, hash: taskHash(smpOld), etag: '1', cal: 'primary' },
    ]
    const ops = planPush(s, links, 'Asia/Kolkata', '2026-12-15', 'remcal')
    expect(ops.map((o) => [o.k, 'task' in o ? o.task.id : o.link.task_id])).toEqual([['create', 'a'], ['move', 'o'], ['delete', 's2']])
  })

  it('reports status and refuses to connect without server settings', async () => {
    const st = await (await google.GET(req('GET', '/api/google/status', undefined, me))).json()
    expect(st).toMatchObject({ configured: false, connected: false })
    const r = await google.GET(req('GET', '/api/google/connect', undefined, me))
    expect(r.headers.get('location')).toBe('/?tab=settings&google=not-configured')
  })

  it('runs a safe full sync against a fake Google: review, separate calendar, undo, bulk stop, remove all', async () => {
    process.env.GOOGLE_CLIENT_ID = 'cid'
    process.env.GOOGLE_CLIENT_SECRET = 'csecret'
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
    const cals = new Map<string, Map<string, GEvent>>([['primary', new Map([
      ['remote1', { id: 'remote1', etag: 'r1', summary: 'Team lunch', start: { dateTime: `${tomorrow}T07:30:00Z` }, end: { dateTime: `${tomorrow}T08:30:00Z` } }],
      ['stray', { id: 'stray', etag: 's1', summary: 'Pushed long ago', start: { dateTime: `${tomorrow}T03:30:00Z` }, end: { dateTime: `${tomorrow}T04:30:00Z` }, extendedProperties: { private: { rememberTask: 'gone-task' } } }],
    ])]])
    const summaries = (cal: string) => [...(cals.get(cal)?.values() ?? [])].map((e) => e.summary).sort()
    const names = new Map<string, string>() // calendar id -> its name in Google
    let failRename = false
    let n = 0
    globalThis.__liforaFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      const m = init?.method ?? 'GET'
      if (url.host === 'oauth2.googleapis.com') return Response.json({ access_token: 'at', refresh_token: 'rt', expires_in: 3600, scope: 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.app.created', id_token: 'x.' + Buffer.from(JSON.stringify({ email: 'me@gmail.com' })).toString('base64url') + '.y' })
      const parts = url.pathname.replace('/calendar/v3/calendars', '').split('/').filter(Boolean).map(decodeURIComponent)
      const [cal, kind, id] = parts
      if (!cal && m === 'POST') { const c = 'remcal' + ++n; cals.set(c, new Map()); names.set(c, JSON.parse(String(init!.body)).summary); return Response.json({ id: c }) }
      const store = cals.get(cal)
      if (!store) return Response.json({ error: { message: 'Not found' } }, { status: 404 })
      if (!kind && m === 'PATCH') {
        if (failRename) return Response.json({ error: { message: 'Backend error' } }, { status: 500 })
        names.set(cal, JSON.parse(String(init!.body)).summary); return Response.json({ id: cal, summary: names.get(cal) })
      }
      if (!kind) { if (m === 'DELETE') cals.delete(cal); return m === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: cal, summary: names.get(cal) }) }
      if (m === 'GET') return Response.json({ items: [...store.values()] })
      if (m === 'POST') { const e = { ...JSON.parse(String(init!.body)), id: 'ev' + ++n, etag: 'e' + n }; store.set(e.id, e); return Response.json(e) }
      if (!store.has(id)) return Response.json({ error: { message: 'Not found' } }, { status: 404 })
      if (m === 'PATCH') { const e = { ...store.get(id)!, ...JSON.parse(String(init!.body)), etag: 'p' + ++n }; store.set(id, e); return Response.json(e) }
      if (m === 'DELETE') { store.delete(id); return new Response(null, { status: 204 }) }
      return new Response('no', { status: 500 })
    }) as typeof fetch
    const post = async (path: string, body: unknown = {}) => google.POST(req('POST', path, body, me))
    const status = async () => (await google.GET(req('GET', '/api/google/status', undefined, me))).json()

    // connect: the state must be signed for this user
    const go = await google.GET(req('GET', '/api/google/connect', undefined, me))
    const stateParam = new URL(go.headers.get('location')!).searchParams.get('state')!
    const cb = await google.GET(req('GET', `/api/google/callback?code=abc&state=${encodeURIComponent(stateParam)}`, undefined, me))
    expect(cb.headers.get('location')).toBe('/?tab=settings&google=connected')
    const forged = await google.GET(req('GET', `/api/google/callback?code=abc&state=${encodeURIComponent(stateParam.replace(/.$/, 'A'))}`, undefined, me))
    expect(forged.headers.get('location')).toBe('/?tab=settings&google=failed')

    const s = emptyState()
    s.settings.timezone = 'Asia/Kolkata'
    s.tasks = [task({ id: 'app1', title: 'Site visit', dueDate: tomorrow, dueTime: '10:00', durationMin: 90 }), task({ id: 'app2', title: 'No time', dueDate: tomorrow }),
      task({ id: 'smp', title: 'Morning walk', dueDate: tomorrow, dueTime: '06:30', sample: true })]
    await saveState(s)

    // nothing syncs before the person has seen the preview
    expect(await status()).toMatchObject({ connected: true, mode: 'review', needsReconnect: false })
    expect((await post('/api/google/sync')).status).toBe(423)
    const pv = await (await post('/api/google/preview')).json()
    expect(pv).toMatchObject({ toGoogle: { create: 1, titles: ['Site visit'] }, fromGoogle: { add: 1, titles: ['Team lunch'] }, calendar: 'Lifora' })
    expect(cals.size).toBe(1) // preview changed nothing

    const r1 = await (await post('/api/google/start', { allow: pv.toGoogle.create })).json()
    expect(r1).toMatchObject({ pulled: 1, pushed: 1, changed: true })
    const rem = [...cals.keys()].find((c) => c !== 'primary')!
    expect(summaries(rem)).toEqual(['Site visit']) // into its own calendar, not the main one
    expect(summaries('primary')).toEqual(['Pushed long ago', 'Team lunch'])
    let data = (await (await state.GET(req('GET', '/api/state', undefined, me))).json()).data as State
    expect(data.tasks.find((t) => t.title === 'Team lunch')).toMatchObject({ source: 'google', dueTime: '13:00' })
    expect((await (await post('/api/google/sync')).json())).toMatchObject({ pulled: 0, pushed: 0, removed: 0 })

    // the app calendar is named Lifora; one made under the old name (Remember) is renamed, one the person renamed is left alone
    expect(names.get(rem)).toBe('Lifora')
    names.set(rem, 'Remember')
    await post('/api/google/preview')
    expect(names.get(rem)).toBe('Remember') // a preview writes nothing
    failRename = true
    expect((await (await post('/api/google/sync')).json())).toMatchObject({ pulled: 0, pushed: 0, removed: 0 }) // a failed rename does not stop sync
    expect(names.get(rem)).toBe('Remember')
    failRename = false
    expect((await (await post('/api/google/sync')).json())).toMatchObject({ pulled: 0, pushed: 0, removed: 0 })
    expect(names.get(rem)).toBe('Lifora')
    names.set(rem, 'My tasks')
    await post('/api/google/sync')
    expect(names.get(rem)).toBe('My tasks')
    names.set(rem, 'Lifora')

    // undo: takes the edit back in Google and pauses
    data.tasks = data.tasks.map((t) => (t.id === 'app1' ? { ...t, title: 'Site visit moved', dueTime: '15:00' } : t))
    await saveState(data)
    expect((await (await post('/api/google/sync')).json()).pushed).toBe(1)
    expect(summaries(rem)).toEqual(['Site visit moved'])
    const st1 = await status()
    expect(st1.last).toMatchObject({ summary: { pushed: 1 }, undone: false })
    expect((await (await post('/api/google/undo')).json())).toMatchObject({ google: 1 })
    expect(summaries(rem)).toEqual(['Site visit'])
    expect((await status()).mode).toBe('paused')
    expect((await post('/api/google/sync')).status).toBe(423)

    // undo of a pull removes what it brought in
    expect((await (await post('/api/google/undo')).json())).toMatchObject({ google: 1, local: 1 })
    data = (await (await state.GET(req('GET', '/api/state', undefined, me))).json()).data as State
    expect(data.tasks.some((t) => t.title === 'Team lunch')).toBe(false)
    expect(summaries(rem)).toEqual([])

    // failsafe: a sudden batch of new events stops before touching Google
    data.tasks = [...data.tasks, ...Array.from({ length: 25 }, (_, i) => task({ id: 'bulk' + i, title: 'Bulk ' + i, dueDate: tomorrow, dueTime: '12:00' }))]
    await saveState(data)
    const r4 = await (await post('/api/google/start', { allow: 0 })).json()
    expect(r4.paused).toMatch(/26 new events/)
    expect(summaries(rem)).toEqual([])
    expect((await status()).mode).toBe('review')
    await (await post('/api/google/start', { allow: 26 })).json()
    expect(summaries(rem)).toHaveLength(26)

    // remove everything Lifora added, including the stray from an old connection
    const rm = await (await post('/api/google/remove', { tasks: true })).json()
    expect(rm.removed).toBeGreaterThanOrEqual(27)
    expect(cals.has(rem)).toBe(false)
    expect(summaries('primary')).toEqual(['Team lunch'])
    data = (await (await state.GET(req('GET', '/api/state', undefined, me))).json()).data as State
    expect(data.tasks.some((t) => t.source === 'google')).toBe(false)
    expect(await status()).toMatchObject({ mode: 'review', hasCalendar: false })

    expect((await (await post('/api/google/disconnect')).json()).ok).toBe(true)
    globalThis.__liforaFetch = undefined
    expect(userId).toBeTruthy()
  })
})

describe('attachments', () => {
  it('stores, serves and deletes files only for their owner', async () => {
    const data = Buffer.from('hello receipt').toString('base64')
    const up = await files.POST(req('POST', '/api/attachments', { name: 'bill.txt', type: 'text/plain', data }, me))
    expect(up.status).toBe(201)
    const meta = await up.json()
    expect(meta).toMatchObject({ name: 'bill.txt', size: 13 })
    const got = await files.GET(req('GET', `/api/attachments?id=${meta.id}`, undefined, me))
    expect(await got.text()).toBe('hello receipt')
    const other = cookieOf(await signup.POST(req('POST', '/api/auth/signup', { email: 'other@example.com', password: 'secret123' })))
    expect((await files.GET(req('GET', `/api/attachments?id=${meta.id}`, undefined, other))).status).toBe(404)
    expect((await files.POST(req('POST', '/api/attachments', { name: 'big', type: 'text/plain', data: 'A'.repeat(4.2e6) }, me))).status).toBe(413)
    await files.DELETE(req('DELETE', `/api/attachments?id=${meta.id}`, undefined, me))
    expect((await files.GET(req('GET', `/api/attachments?id=${meta.id}`, undefined, me))).status).toBe(404)
  })
})
