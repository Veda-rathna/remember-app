// Runs every 15 minutes (Vercel Schedules, see vercel.json): sends due push notifications
// and keeps Google Calendar in step for connected accounts. Safe to run more than once:
// every notification has a key that is recorded before it is sent.
import { db } from './_lib/db.js'
import { handle, json } from './_lib/http.js'
import { duePushes } from './_lib/notify.js'
import { pushToUser } from './_lib/push.js'
import { syncUser } from './_lib/gcal.js'
import { googleConfig } from './_lib/gcal.js'

export const GET = handle(async (req) => {
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get('authorization')
  const fromScheduler = req.headers.get('ce-type')?.startsWith('com.vercel.schedule') || req.headers.get('user-agent')?.startsWith('vercel-cron')
  if (secret ? auth !== `Bearer ${secret}` : !fromScheduler) return json(401, { error: 'Unauthorized' })
  const q = await db()
  const now = new Date()
  let sent = 0, users = 0, synced = 0
  const rows = await q(`select s.user_id, s.data from user_state s where exists (select 1 from push_subs p where p.user_id = s.user_id)`)
  for (const r of rows) {
    users++
    try {
      const keys = await q(`select key from push_log where user_id = $1 and sent_at > now() - interval '40 days'`, [r.user_id])
      const due = duePushes(r.data as object, now, new Set(keys.map((k) => String(k.key))))
      for (const d of due) {
        // claim the key first so two overlapping runs never send the same alert twice
        const claimed = await q(`insert into push_log (user_id, key) values ($1, $2) on conflict do nothing returning key`, [r.user_id, d.key])
        if (!claimed.length || d.silent) continue
        sent += await pushToUser(q, String(r.user_id), { title: d.title, body: d.body, url: d.url, tag: d.tag })
      }
    } catch (e) { console.error('notify failed', r.user_id, e) }
  }
  await q(`delete from push_log where sent_at < now() - interval '45 days'`)
  if (googleConfig()) {
    const accts = await q(`select user_id from google_accounts where mode = 'on' and (last_sync is null or last_sync < now() - interval '10 minutes') order by last_sync nulls first limit 25`)
    for (const a of accts) {
      try { await syncUser(q, String(a.user_id), now); synced++ } catch (e) { console.error('google sync failed', a.user_id, (e as Error).message) }
    }
  }
  return json(200, { users, sent, synced })
})
