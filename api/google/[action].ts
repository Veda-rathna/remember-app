// Google Calendar: /api/google/connect, /callback, /status (GET) and
// /sync, /preview, /start, /pause, /undo, /remove, /disconnect (POST).
import { db } from '../_lib/db.js'
import { requireUser, signValue, verifySigned } from '../_lib/auth.js'
import { HttpError, handle, json } from '../_lib/http.js'
import { GoogleError, SCOPES, APP_CALENDAR, googleConfig, hasAppScope, lastJournal, removeAll, syncUser, undoLast } from '../_lib/gcal.js'

const action = (req: Request) => new URL(req.url).pathname.split('/').filter(Boolean).pop()
const origin = (req: Request) => process.env.APP_URL || new URL(req.url).origin
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store' } })

export const GET = handle(async (req) => {
  const a = action(req)
  const cfg = googleConfig()
  if (a === 'status') {
    const userId = await requireUser(req)
    const q = await db()
    const rows = await q(`select email, last_sync, last_error, mode, scope, app_calendar from google_accounts where user_id = $1`, [userId])
    const r = rows[0]
    return json(200, { configured: !!cfg, connected: !!r, email: r?.email ?? '', lastSync: r?.last_sync ?? null, lastError: r?.last_error ?? null,
      mode: r?.mode ?? 'review', needsReconnect: !!r && !hasAppScope({ scope: String(r.scope ?? '') }), calendar: APP_CALENDAR,
      hasCalendar: !!r?.app_calendar, last: r ? await lastJournal(q, userId) : null })
  }
  if (a === 'connect') {
    const userId = await requireUser(req)
    if (!cfg) return redirect('/?tab=settings&google=not-configured')
    const state = await signValue({ u: userId, e: Date.now() + 10 * 60_000 })
    const qs = new URLSearchParams({ client_id: cfg.id, redirect_uri: `${origin(req)}/api/google/callback`, response_type: 'code', scope: SCOPES,
      access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state })
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${qs}`)
  }
  if (a === 'callback') {
    const url = new URL(req.url)
    const st = await verifySigned<{ u: string; e: number }>(url.searchParams.get('state'))
    const userId = await requireUser(req).catch(() => null)
    if (!cfg || !st || st.e < Date.now() || st.u !== userId) return redirect('/?tab=settings&google=failed')
    if (url.searchParams.get('error') || !url.searchParams.get('code')) return redirect('/?tab=settings&google=cancelled')
    const r = await (globalThis.__rememberFetch ?? fetch)('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: url.searchParams.get('code')!, client_id: cfg.id, client_secret: cfg.secret, redirect_uri: `${origin(req)}/api/google/callback`, grant_type: 'authorization_code' }),
    })
    const t = await r.json() as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string }
    if (!r.ok || !t.refresh_token) return redirect('/?tab=settings&google=failed')
    let email = ''
    try { email = JSON.parse(Buffer.from(String(t.id_token).split('.')[1], 'base64url').toString()).email ?? '' } catch { /* optional */ }
    const q = await db()
    // a new connection always starts in review: nothing is synced until the person checks the preview
    await q(`insert into google_accounts (user_id, email, refresh_token, access_token, expires_at, scope, mode) values ($1, $2, $3, $4, $5, $6, 'review')
             on conflict (user_id) do update set email = excluded.email, refresh_token = excluded.refresh_token, access_token = excluded.access_token,
             expires_at = excluded.expires_at, scope = excluded.scope, mode = 'review', last_error = null`,
      [userId, email, t.refresh_token, t.access_token ?? '', Date.now() + (t.expires_in ?? 3600) * 1000, t.scope ?? ''])
    return redirect('/?tab=settings&google=connected')
  }
  throw new HttpError(404, 'Not found')
})

export const POST = handle(async (req) => {
  const userId = await requireUser(req)
  const q = await db()
  const a = action(req)
  const run = async <T>(f: () => Promise<T>) => {
    try { return json(200, await f()) } catch (e) {
      if (e instanceof GoogleError) throw new HttpError([401, 403, 404, 409, 423, 503].includes(e.status) ? e.status : 502, e.message)
      throw e
    }
  }
  if (a === 'sync') return run(() => syncUser(q, userId))
  if (a === 'preview') return run(async () => (await syncUser(q, userId, new Date(), { preview: true })).preview)
  if (a === 'start') {
    // the person saw the preview: allow that many new events once, then sync
    const body = await req.json().catch(() => ({})) as { allow?: number }
    const allow = Math.max(0, Math.min(500, Math.floor(Number(body.allow) || 0)))
    const up = await q(`update google_accounts set mode = 'on', allow_new = $2, last_error = null where user_id = $1 returning user_id`, [userId, allow])
    if (!up.length) throw new HttpError(404, 'Google Calendar is not connected.')
    return run(() => syncUser(q, userId))
  }
  if (a === 'pause') {
    await q(`update google_accounts set mode = 'paused' where user_id = $1`, [userId])
    return json(200, { ok: true })
  }
  if (a === 'undo') return run(() => undoLast(q, userId))
  if (a === 'remove') {
    const body = await req.json().catch(() => ({})) as { tasks?: boolean }
    return run(() => removeAll(q, userId, { tasks: !!body.tasks }))
  }
  if (a === 'disconnect') {
    const rows = await q(`select refresh_token from google_accounts where user_id = $1`, [userId])
    if (rows.length) await (globalThis.__rememberFetch ?? fetch)(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(String(rows[0].refresh_token))}`, { method: 'POST' }).catch(() => {})
    await q(`delete from google_accounts where user_id = $1`, [userId])
    await q(`delete from gcal_links where user_id = $1`, [userId])
    return json(200, { ok: true })
  }
  throw new HttpError(404, 'Not found')
})
