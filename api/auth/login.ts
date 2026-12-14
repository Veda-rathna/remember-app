import { db } from '../_lib/db.js'
import { normalEmail, sessionCookie, verifyPassword } from '../_lib/auth.js'
import { HttpError, handle, json, readJson } from '../_lib/http.js'

const MAX_FAILS = 10 // per email per 15 minutes

export const POST = handle(async (req) => {
  const body = await readJson<{ email?: string; password?: string }>(req, 10_000)
  const email = normalEmail(body.email)
  const password = String(body.password ?? '')
  const q = await db()
  const fails = await q(`select count(*)::int as n from login_failures where email = $1 and at > now() - interval '15 minutes'`, [email])
  if (Number(fails[0].n) >= MAX_FAILS) throw new HttpError(429, 'Too many wrong attempts. Please wait 15 minutes and try again.')
  const rows = await q(`select id, email, name, pass_hash from users where email = $1`, [email])
  const user = rows[0]
  if (!user || !(await verifyPassword(password, String(user.pass_hash)))) {
    await q(`insert into login_failures (email) values ($1)`, [email])
    await q(`delete from login_failures where at < now() - interval '1 day'`)
    throw new HttpError(401, 'Wrong email or password.')
  }
  await q(`delete from login_failures where email = $1`, [email])
  const id = String(user.id)
  return json(200, { user: { id, email: user.email, name: user.name } }, { 'set-cookie': await sessionCookie(id) })
})
