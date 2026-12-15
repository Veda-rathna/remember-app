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
  `create table if not exists push_subs (
     endpoint text primary key,
     user_id uuid not null references users(id) on delete cascade,
     keys jsonb not null,
     ua text not null default '',
     created_at timestamptz not null default now()
   )`,
  `create index if not exists push_subs_user on push_subs (user_id)`,
  `create table if not exists push_log (
     user_id uuid not null references users(id) on delete cascade,
     key text not null,
     sent_at timestamptz not null default now(),
     primary key (user_id, key)
   )`,
  `create table if not exists google_accounts (
     user_id uuid primary key references users(id) on delete cascade,
     email text not null default '',
     refresh_token text not null,
     access_token text not null default '',
     expires_at bigint not null default 0,
     calendar_id text not null default 'primary',
     last_sync timestamptz,
     last_error text
   )`,
  `create table if not exists gcal_links (
     user_id uuid not null references users(id) on delete cascade,
     task_id text not null,
     event_id text not null,
     origin text not null,
     hash text not null,
     etag text not null default '',
     primary key (user_id, task_id)
   )`,
  `create table if not exists attachments (
     id uuid primary key,
     user_id uuid not null references users(id) on delete cascade,
     name text not null,
     type text not null,
     size integer not null,
     data text not null,
     created_at timestamptz not null default now()
   )`,
  `create index if not exists attachments_user on attachments (user_id)`,
  // Google sync safety: separate "Remember" calendar, review before the first sync, pause, undo.
  // Existing connections start in 'review' so nothing syncs again until the person checks it.
  `alter table google_accounts add column if not exists app_calendar text not null default ''`,
  `alter table google_accounts add column if not exists mode text not null default 'review'`,
  `alter table google_accounts add column if not exists allow_new integer not null default 0`,
  `alter table google_accounts add column if not exists scope text not null default ''`,
  `alter table gcal_links add column if not exists cal text not null default 'primary'`,
  `create table if not exists gcal_journal (
     id bigserial primary key,
     user_id uuid not null references users(id) on delete cascade,
     at timestamptz not null default now(),
     summary jsonb not null,
     ops jsonb not null,
     undone boolean not null default false
   )`,
  `create index if not exists gcal_journal_user on gcal_journal (user_id, id desc)`,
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
