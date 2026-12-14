export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  })
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

/** Reads a JSON body. Requiring application/json also blocks simple cross-site form posts. */
export async function readJson<T>(req: Request, maxBytes = 1_000_000): Promise<T> {
  if (!(req.headers.get('content-type') || '').includes('application/json')) throw new HttpError(415, 'Expected JSON')
  const text = await req.text()
  if (text.length > maxBytes) throw new HttpError(413, 'Your data is too large to save in one go.')
  try { return JSON.parse(text) as T } catch { throw new HttpError(400, 'Invalid JSON') }
}

export function getCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get('cookie') || ''
  for (const part of raw.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return undefined
}

/** Wraps a handler so thrown HttpErrors become JSON responses and anything else a 500. */
export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      return await fn(req)
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.message })
      console.error(e)
      return json(500, { error: 'Server error. Please try again.' })
    }
  }
}
