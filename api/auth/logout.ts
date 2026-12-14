import { clearCookie } from '../_lib/auth.js'
import { json } from '../_lib/http.js'

export async function POST(): Promise<Response> {
  return json(200, { ok: true }, { 'set-cookie': clearCookie() })
}
