// Database access for the API. Production: Neon serverless Postgres over HTTP (DATABASE_URL).
// Local dev and tests inject an in-process Postgres (PGlite) through globalThis.__rememberQuery.
export type Row = Record<string, unknown>
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>

declare global {
  // eslint-disable-next-line no-var
  var __rememberQuery: Query | undefined
}

let prod: Query | undefined
let ready: Promise<void> | undefined
let readyFor: Query | undefined

const SCHEMA = [
  `create table if not exists users (
     id uuid primary key,
     email text not null unique,
     name text not null default '',
     pass_hash text not null,
     created_at timestamptz not null default now()
   )`,
  `create table if not exists user_state (
     user_id uuid primary key references users(id) on delete cascade,
     data jsonb not null,
     rev integer not null default 1,
     updated_at timestamptz not null default now()
   )`,
  `create table if not exists login_failures (
     email text not null,
     at timestamptz not null default now()
   )`,
  `create index if not exists login_failures_email_at on login_failures (email, at)`,
  `create table if not exists app_config (key text primary key, value text not null)`,
]

async function connect(): Promise<Query> {
  if (globalThis.__rememberQuery) return globalThis.__rememberQuery
  if (!prod) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL
    if (!url) throw new Error('DATABASE_URL is not set. Connect a Neon database to this Vercel project.')
    const { neon } = await import('@neondatabase/serverless')
    const sql = neon(url)
    prod = (text, params = []) => sql.query(text, params) as Promise<Row[]>
  }
  return prod
}

/** Returns a query function, creating the tables on first use (safe to run repeatedly). */
export async function db(): Promise<Query> {
  const q = await connect()
  if (!ready || readyFor !== q) {
    readyFor = q
    ready = (async () => { for (const s of SCHEMA) await q(s) })()
    ready.catch(() => { ready = undefined })
  }
  await ready
  return q
}
