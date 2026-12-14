// Dev only: serves the /api functions inside `vite dev`, the same way Vercel does in production.
// With no DATABASE_URL it uses PGlite, a real Postgres running in-process, stored in .local-db/.
import type { Plugin, ViteDevServer } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { existsSync } from 'node:fs'
import path from 'node:path'

async function useLocalDb() {
  if (process.env.DATABASE_URL || globalThis.__rememberQuery) return
  const { PGlite } = await import('@electric-sql/pglite')
  const pg = new PGlite(path.resolve('.local-db'))
  globalThis.__rememberQuery = async (text, params = []) => (await pg.query(text, params)).rows as Record<string, unknown>[]
  console.log('[api] using local PGlite database in .local-db/ (set DATABASE_URL to use Neon)')
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v); else if (v) headers.set(k, v.join(', '))
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
  return new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined })
}

async function send(res: ServerResponse, r: Response) {
  res.statusCode = r.status
  r.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(Buffer.from(await r.arrayBuffer()))
}

declare global {
  // eslint-disable-next-line no-var
  var __rememberQuery: ((text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>) | undefined
}

export default function apiPlugin(): Plugin {
  return {
    name: 'remember-api',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://x')
        if (!url.pathname.startsWith('/api/')) return next()
        let file = path.resolve(`.${url.pathname}.ts`)
        // dynamic routes like api/push/[action].ts, as Vercel serves them
        if (!existsSync(file)) file = path.resolve(`.${url.pathname.replace(/\/[^/]+$/, '')}/[action].ts`)
        if (url.pathname.includes('/_') || !existsSync(file)) return send(res, Response.json({ error: 'Not found' }, { status: 404 }))
        try {
          await useLocalDb()
          const mod = await server.ssrLoadModule(file)
          const fn = mod[req.method || 'GET']
          if (typeof fn !== 'function') return send(res, Response.json({ error: 'Method not allowed' }, { status: 405 }))
          await send(res, await fn(await toRequest(req)))
        } catch (e) {
          console.error(e)
          send(res, Response.json({ error: 'Server error' }, { status: 500 }))
        }
      })
    },
  }
}
