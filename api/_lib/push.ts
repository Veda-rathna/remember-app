// Web push (VAPID). Keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, or are generated once and kept in the database.
import webpush from 'web-push'
import type { Query } from './db.js'

export interface PushPayload { title: string; body: string; url?: string; tag?: string }
export interface SubRow { endpoint: string; keys: { p256dh: string; auth: string } }
type Sender = (sub: SubRow, payload: string, opts: webpush.RequestOptions) => Promise<{ statusCode: number }>

declare global {
  // eslint-disable-next-line no-var
  var __rememberPushSend: Sender | undefined
}

let cached: { publicKey: string; privateKey: string } | undefined
export async function vapidKeys(q: Query) {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  if (cached) return cached
  await q(`insert into app_config (key, value) values ('vapid', $1) on conflict (key) do nothing`, [JSON.stringify(webpush.generateVAPIDKeys())])
  const rows = await q(`select value from app_config where key = 'vapid'`)
  cached = JSON.parse(String(rows[0].value))
  return cached!
}

/** Sends to every device of a user; removes subscriptions the browser has dropped. Returns how many were delivered. */
export async function pushToUser(q: Query, userId: string, p: PushPayload): Promise<number> {
  const subs = await q(`select endpoint, keys from push_subs where user_id = $1`, [userId]) as unknown as SubRow[]
  if (!subs.length) return 0
  const { publicKey, privateKey } = await vapidKeys(q)
  const send: Sender = globalThis.__rememberPushSend ?? ((s, body, opts) => webpush.sendNotification(s, body, opts))
  const opts = { TTL: 6 * 3600, urgency: 'high' as const, vapidDetails: { subject: process.env.PUSH_SUBJECT || 'https://remember-life-app.vercel.app', publicKey, privateKey } }
  let ok = 0
  await Promise.all(subs.map(async (s) => {
    try {
      await send({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(p), opts)
      ok++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await q(`delete from push_subs where endpoint = $1`, [s.endpoint])
      else console.error('push failed', code, (e as Error).message)
    }
  }))
  return ok
}
