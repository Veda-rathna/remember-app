import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { db } from './db.js'
import { HttpError, getCookie } from './http.js'

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
export const COOKIE = 'remember_session'
const SESSION_DAYS = 90

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scrypt(pw, salt, 64, SCRYPT)
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split('$')
  if (kind !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'base64')
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), expected.length, SCRYPT)
  return got.length === expected.length && timingSafeEqual(got, expected)
}

let secretCache: string | undefined
/** Signing key: AUTH_SECRET if set, otherwise a random key generated once and kept in the database. */
async function secret(): Promise<string> {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET
  if (secretCache) return secretCache
  const q = await db()
  await q(`insert into app_config (key, value) values ('auth_secret', $1) on conflict (key) do nothing`, [randomBytes(32).toString('base64url')])
  const rows = await q(`select value from app_config where key = 'auth_secret'`)
  secretCache = String(rows[0].value)
  return secretCache
}

const sign = (data: string, key: string) => createHmac('sha256', key).update(data).digest('base64url')

/** Signs a small JSON value (e.g. OAuth state) with the app key; verifySigned returns it back or null. */
export async function signValue(value: unknown): Promise<string> {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${payload}.${sign(payload, await secret())}`
}
export async function verifySigned<T>(token: string | null | undefined): Promise<T | null> {
  const [payload, mac] = (token || '').split('.')
  if (!payload || !mac) return null
  const good = Buffer.from(sign(payload, await secret()))
  const given = Buffer.from(mac)
  if (good.length !== given.length || !timingSafeEqual(good, given)) return null
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()) as T } catch { return null }
}

export async function sessionCookie(userId: string): Promise<string> {
  const exp = Date.now() + SESSION_DAYS * 86_400_000
  const payload = Buffer.from(JSON.stringify({ u: userId, e: exp })).toString('base64url')
  const token = `${payload}.${sign(payload, await secret())}`
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`

/** Returns the signed-in user's id, or throws 401. */
export async function requireUser(req: Request): Promise<string> {
  const token = getCookie(req, COOKIE)
  const [payload, mac] = (token || '').split('.')
  if (!payload || !mac) throw new HttpError(401, 'Please sign in.')
  const good = Buffer.from(sign(payload, await secret()))
  const given = Buffer.from(mac)
  if (good.length !== given.length || !timingSafeEqual(good, given)) throw new HttpError(401, 'Please sign in.')
  const { u, e } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { u: string; e: number }
  if (!u || Date.now() > e) throw new HttpError(401, 'Your session has ended. Please sign in again.')
  return u
}

export const normalEmail = (e: unknown) => String(e ?? '').trim().toLowerCase()
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254
