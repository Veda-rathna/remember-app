// Task attachments: POST {name, type, data (base64)} -> metadata; GET ?id= -> the file; DELETE ?id=.
import { randomUUID } from 'node:crypto'
import { db } from './_lib/db.js'
import { requireUser } from './_lib/auth.js'
import { HttpError, handle, json, readJson } from './_lib/http.js'

const MAX_FILE = 3 * 1024 * 1024
const idOf = (req: Request) => {
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(400, 'Bad id')
  return id
}

export const POST = handle(async (req) => {
  const userId = await requireUser(req)
  const b = await readJson<{ name?: string; type?: string; data?: string }>(req, Math.ceil(MAX_FILE * 1.4) + 2000)
  const data = String(b.data ?? '')
  const size = Math.floor((data.length * 3) / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
  if (!data || !/^[A-Za-z0-9+/]+=*$/.test(data)) throw new HttpError(400, 'No file')
  if (size > MAX_FILE) throw new HttpError(413, 'Files can be up to 3 MB.')
  const name = String(b.name ?? 'file').replace(/[\r\n"\\/]/g, '_').slice(0, 120) || 'file'
  const type = /^[\w.+-]+\/[\w.+-]+$/.test(String(b.type)) ? String(b.type) : 'application/octet-stream'
  const q = await db()
  const used = await q(`select coalesce(sum(size), 0)::bigint as n from attachments where user_id = $1`, [userId])
  if (Number(used[0].n) + size > 200 * 1024 * 1024) throw new HttpError(413, 'Attachment storage is full (200 MB). Remove some files first.')
  const id = randomUUID()
  await q(`insert into attachments (id, user_id, name, type, size, data) values ($1, $2, $3, $4, $5, $6)`, [id, userId, name, type, size, data])
  return json(201, { id, name, type, size, addedAt: new Date().toISOString().slice(0, 10) })
})

export const GET = handle(async (req) => {
  const userId = await requireUser(req)
  const rows = await (await db())(`select name, type, data from attachments where id = $1 and user_id = $2`, [idOf(req), userId])
  if (!rows.length) throw new HttpError(404, 'File not found')
  const r = rows[0]
  const inline = /^(image\/(png|jpeg|gif|webp)|application\/pdf|text\/plain)$/.test(String(r.type))
  return new Response(Buffer.from(String(r.data), 'base64'), {
    headers: {
      'content-type': inline ? String(r.type) : 'application/octet-stream',
      'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(String(r.name))}"`,
      'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  })
})

export const DELETE = handle(async (req) => {
  const userId = await requireUser(req)
  await (await db())(`delete from attachments where id = $1 and user_id = $2`, [idOf(req), userId])
  return json(200, { ok: true })
})
