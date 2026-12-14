import { randomUUID } from 'node:crypto'
import { db } from '../_lib/db.js'
import { hashPassword, normalEmail, sessionCookie, validEmail } from '../_lib/auth.js'
import { HttpError, handle, json, readJson } from '../_lib/http.js'

export const POST = handle(async (req) => {
  const body = await readJson<{ email?: string; password?: string; name?: string }>(req, 10_000)
  const email = normalEmail(body.email)
  const password = String(body.password ?? '')
  const name = String(body.name ?? '').trim().slice(0, 80)
  if (!validEmail(email)) throw new HttpError(400, 'Please enter a valid email address.')
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.')
  if (password.length > 200) throw new HttpError(400, 'Password is too long.')
  const q = await db()
  const id = randomUUID()
  const rows = await q(
    `insert into users (id, email, name, pass_hash) values ($1, $2, $3, $4) on conflict (email) do nothing returning id`,
    [id, email, name, await hashPassword(password)],
  )
  if (!rows.length) throw new HttpError(409, 'An account with this email already exists. Please sign in.')
  return json(201, { user: { id, email, name } }, { 'set-cookie': await sessionCookie(id) })
})
