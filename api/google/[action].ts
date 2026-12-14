// Google Calendar: /api/google/connect, /callback, /status (GET) and /sync, /disconnect (POST).
import { db } from '../_lib/db.js'
import { requireUser, signValue, verifySigned } from '../_lib/auth.js'
import { HttpError, handle, json } from '../_lib/http.js'
import { GoogleError, SCOPES, googleConfig, syncUser } from '../_lib/gcal.js'

const action = (req: Request) => new URL(req.url).pathname.split('/').filter(Boolean).pop()
const origin = (req: Request) => process.env.APP_URL || new URL(req.url).origin
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store' } })

export const GET = handle(async (req) => {
  const a = action(req)
  const cfg = googleConfig()
  if (a === 'status') {
    const userId = await requireUser(req)
    const rows = await (await db())(`select email, last_sync, last_error from google_accounts where user_id = $1`, [userId])
    const r = rows[0]
    return json(200, { configured: !!cfg, connected: !!r, email: r?.email ?? '', lastSync: r?.last_sync ?? null, lastError: r?.last_error ?? null })
  }
  if (a === 'connect') {
    const userId = await requireUser(req)
    if (!cfg) return redirect('/?tab=more&focus=settings&google=not-configured')
    const state = await signValue({ u: userId, e: Date.now() + 10 * 60_000 })
    const qs = new URLSearchParams({ client_id: cfg.id, redirect_uri: `${origin(req)}/api/google/callback`, response_type: 'code', scope: SCOPES,
      access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state })
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${qs}`)
  }
  if (a === 'callback') {
    const url = new URL(req.url)
    const st = await verifySigned<{ u: string; e: number }>(url.searchParams.get('state'))
    const userId = await requireUser(req).catch(() => null)
    if (!cfg || !st || st.e < Date.now() || st.u !== userId) return redirect('/?tab=more&focus=settings&google=failed')
    if (url.searchParams.get('error') || !url.searchParams.get('code')) return redirect('/?tab=more&focus=settings&google=cancelled')
    const r = await (globalThis.__rememberFetch ?? fetch)('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: url.searchParams.get('code')!, client_id: cfg.id, client_secret: cfg.secret, redirect_uri: `${origin(req)}/api/google/callback`, grant_type: 'authorization_code' }),
    })
    const t = await r.json() as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string }
    if (!r.ok || !t.refresh_token) return redirect('/?tab=more&focus=settings&google=failed')
    let email = ''
    try { email = JSON.parse(Buffer.from(String(t.id_token).split('.')[1], 'base64url').toString()).email ?? '' } catch { /* optional */ }
    const q = await db()
    await q(`insert into google_accounts (user_id, email, refresh_token, access_token, expires_at) values ($1, $2, $3, $4, $5)
             on conflict (user_id) do update set email = excluded.email, refresh_token = excluded.refresh_token, access_token = excluded.access_token,
             expires_at = excluded.expires_at, last_error = null`,
      [userId, email, t.refresh_token, t.access_token ?? '', Date.now() + (t.expires_in ?? 3600) * 1000])
    await q(`delete from gcal_links where user_id = $1`, [userId])
    return redirect('/?tab=more&focus=settings&google=connected')
  }
  throw new HttpError(404, 'Not found')
})

export const POST = handle(async (req) => {
  const userId = await requireUser(req)
  const q = await db()
  const a = action(req)
  if (a === 'sync') {
    try { return json(200, await syncUser(q, userId)) } catch (e) {
      if (e instanceof GoogleError) throw new HttpError(e.status === 401 || e.status === 404 || e.status === 409 || e.status === 503 ? e.status : 502, e.message)
      throw e
    }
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
