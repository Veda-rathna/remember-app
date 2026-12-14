// Runs the real API handlers against PGlite (in-memory Postgres), as Neon would in production.
import { beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import * as signup from '../api/auth/signup'
import * as login from '../api/auth/login'
import * as me from '../api/me'
import * as state from '../api/state'

beforeAll(async () => {
  const pg = new PGlite()
  globalThis.__rememberQuery = async (text, params = []) => (await pg.query(text, params)).rows as Record<string, unknown>[]
})

const post = (body: unknown, cookie = '') =>
  new Request('http://x/api', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) })
const get = (cookie: string) => new Request('http://x/api', { headers: { cookie } })
const put = (body: unknown, cookie: string) =>
  new Request('http://x/api', { method: 'PUT', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) })
const cookieOf = (r: Response) => (r.headers.get('set-cookie') || '').split(';')[0]
const doc = (title: string) => ({ tasks: [{ id: 't1', title }], assets: [], subscriptions: [] })

describe('accounts and data API', () => {
  let a = ''
  let b = ''

  it('creates unique accounts', async () => {
    const r = await signup.POST(post({ email: 'Appa@Example.com ', password: 'secret123', name: 'Appa' }))
    expect(r.status).toBe(201)
    a = cookieOf(r)
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly/)
    const dup = await signup.POST(post({ email: 'appa@example.com', password: 'another123' }))
    expect(dup.status).toBe(409)
    const r2 = await signup.POST(post({ email: 'amma@example.com', password: 'secret456' }))
    b = cookieOf(r2)
  })

  it('rejects weak or bad input', async () => {
    expect((await signup.POST(post({ email: 'nope', password: 'secret123' }))).status).toBe(400)
    expect((await signup.POST(post({ email: 'x@y.com', password: 'short' }))).status).toBe(400)
  })

  it('logs in with the right password only', async () => {
    expect((await login.POST(post({ email: 'appa@example.com', password: 'wrong-one' }))).status).toBe(401)
    const r = await login.POST(post({ email: 'APPA@example.com', password: 'secret123' }))
    expect(r.status).toBe(200)
    const who = await (await me.GET(get(cookieOf(r)))).json()
    expect(who.user.email).toBe('appa@example.com')
  })

  it('blocks requests without a valid session', async () => {
    expect((await me.GET(get(''))).status).toBe(401)
    expect((await state.GET(get(a.replace(/.$/, 'x')))).status).toBe(401)
  })

  it('stores data per user with revisions and detects conflicts', async () => {
    expect(await (await state.GET(get(a))).json()).toEqual({ data: null, rev: 0 })
    const first = await state.PUT(put({ data: doc('one'), baseRev: 0 }, a))
    expect(await first.json()).toEqual({ rev: 1 })
    const second = await state.PUT(put({ data: doc('two'), baseRev: 1 }, a))
    expect(await second.json()).toEqual({ rev: 2 })
    const stale = await state.PUT(put({ data: doc('stale'), baseRev: 1 }, a))
    expect(stale.status).toBe(409)
    expect((await stale.json()).data.tasks[0].title).toBe('two')
    // the other user sees nothing of user A's data
    expect(await (await state.GET(get(b))).json()).toEqual({ data: null, rev: 0 })
  })

  it('locks an email after many wrong passwords', async () => {
    for (let i = 0; i < 10; i++) await login.POST(post({ email: 'amma@example.com', password: 'bad-pass-' + i }))
    expect((await login.POST(post({ email: 'amma@example.com', password: 'secret456' }))).status).toBe(429)
  })
})
