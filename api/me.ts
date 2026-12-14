import { db } from './_lib/db.js'
import { clearCookie, requireUser } from './_lib/auth.js'
import { handle, json } from './_lib/http.js'

export const GET = handle(async (req) => {
  const id = await requireUser(req)
  const rows = await (await db())(`select id, email, name from users where id = $1`, [id])
  if (!rows.length) return json(401, { error: 'Account not found.' }, { 'set-cookie': clearCookie() })
  return json(200, { user: rows[0] })
})
