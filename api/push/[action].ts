// /api/push/key (GET), /api/push/subscribe, /api/push/unsubscribe, /api/push/test (POST)
import { db } from '../_lib/db.js'
import { requireUser } from '../_lib/auth.js'
import { HttpError, handle, json, readJson } from '../_lib/http.js'
import { pushToUser, vapidKeys } from '../_lib/push.js'

const action = (req: Request) => new URL(req.url).pathname.split('/').filter(Boolean).pop()

export const GET = handle(async (req) => {
  if (action(req) !== 'key') throw new HttpError(404, 'Not found')
  const { publicKey } = await vapidKeys(await db())
  return json(200, { publicKey })
})

export const POST = handle(async (req) => {
  const userId = await requireUser(req)
  const q = await db()
  const a = action(req)
  if (a === 'subscribe') {
    const b = await readJson<{ subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } }>(req, 10_000)
    const s = b.subscription
    if (!s?.endpoint || !/^https:\/\//.test(s.endpoint) || !s.keys?.p256dh || !s.keys?.auth) throw new HttpError(400, 'Invalid subscription')
    await q(`insert into push_subs (endpoint, user_id, keys, ua) values ($1, $2, $3::jsonb, $4)
             on conflict (endpoint) do update set user_id = excluded.user_id, keys = excluded.keys, ua = excluded.ua`,
      [s.endpoint, userId, JSON.stringify({ p256dh: s.keys.p256dh, auth: s.keys.auth }), (req.headers.get('user-agent') || '').slice(0, 200)])
    const n = await q(`select count(*)::int as n from push_subs where user_id = $1`, [userId])
    return json(200, { ok: true, devices: n[0].n })
  }
  if (a === 'unsubscribe') {
    const b = await readJson<{ endpoint?: string }>(req, 10_000)
    await q(`delete from push_subs where endpoint = $1 and user_id = $2`, [String(b.endpoint ?? ''), userId])
    return json(200, { ok: true })
  }
  if (a === 'test') {
    const sent = await pushToUser(q, userId, { title: 'Remember', body: 'Notifications are working on this device.', url: '/?tab=more', tag: 'test' })
    return json(200, { sent })
  }
  throw new HttpError(404, 'Not found')
})
