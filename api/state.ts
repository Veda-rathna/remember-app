// One JSON document per user holding all their Remember data, with a revision number
// so two devices editing at once never silently overwrite each other.
import { db } from './_lib/db.js'
import { requireUser } from './_lib/auth.js'
import { HttpError, handle, json, readJson } from './_lib/http.js'

const MAX_BYTES = 4_000_000 // Vercel allows 4.5 MB request bodies

export const GET = handle(async (req) => {
  const userId = await requireUser(req)
  const rows = await (await db())(`select data, rev from user_state where user_id = $1`, [userId])
  return json(200, rows.length ? { data: rows[0].data, rev: rows[0].rev } : { data: null, rev: 0 })
})

export const PUT = handle(async (req) => {
  const userId = await requireUser(req)
  const body = await readJson<{ data?: unknown; baseRev?: number }>(req, MAX_BYTES)
  const data = body.data as Record<string, unknown> | undefined
  if (!data || typeof data !== 'object' || !Array.isArray(data.tasks) || !Array.isArray(data.assets)) throw new HttpError(400, 'Invalid data.')
  const baseRev = Number(body.baseRev ?? -1)
  const q = await db()
  const text = JSON.stringify(data)
  const rows = baseRev === 0
    ? await q(`insert into user_state (user_id, data) values ($1, $2::jsonb) on conflict (user_id) do nothing returning rev`, [userId, text])
    : await q(`update user_state set data = $2::jsonb, rev = rev + 1, updated_at = now() where user_id = $1 and rev = $3 returning rev`, [userId, text, baseRev])
  if (rows.length) return json(200, { rev: rows[0].rev })
  // Someone else (another device) saved first: send back the latest copy so the app can merge.
  const cur = await q(`select data, rev from user_state where user_id = $1`, [userId])
  return json(409, { error: 'Changed on another device', data: cur[0]?.data ?? null, rev: cur[0]?.rev ?? 0 })
})
