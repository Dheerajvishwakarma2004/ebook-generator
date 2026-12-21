// Shared guards for the stateless book routes (/api/compile-ebook, /api/export):
// a streaming body-size cap (the body is never buffered past the limit) and a
// per-client rate limit. Server only.
import { rateLimit } from './rate-limit'
import { clientIp, parseCookies, SESSION_COOKIE, sha256 } from './security'

export class GuardError extends Error {
  constructor(
    public status: number,
    message: string,
    public headers: Record<string, string> = {}
  ) {
    super(message)
  }
}

/** Compile input is capped at 2,000,000 characters of chapter text plus metadata. */
export const BOOK_BODY_LIMIT = 4 * 1024 * 1024

export async function readJsonLimited(request: Request, limit = BOOK_BODY_LIMIT): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(declared) && declared > limit) throw new GuardError(413, 'Request body too large')
  const type = request.headers.get('content-type') ?? ''
  if (!/^application\/json\b/i.test(type)) throw new GuardError(415, 'Content-Type must be application/json')
  if (!request.body) throw new GuardError(400, 'Request body must be valid JSON')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel().catch(() => undefined)
      throw new GuardError(413, 'Request body too large')
    }
    chunks.push(value)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new GuardError(400, 'Request body must be valid JSON')
  }
}

// Book rendering is CPU bound, so it is limited per caller: by session when signed in
// with the built-in backend, by address behind a trusted proxy, else one shared bucket.
const BOOK_LIMIT = { count: 60, windowMs: 60_000 }
const SHARED_BOOK_LIMIT = { count: 600, windowMs: 60_000 }

export function limitBookRequests(request: Request, route: string) {
  const session = parseCookies(request.headers.get('cookie'))[SESSION_COOKIE]
  const ip = clientIp(request)
  const key = session ? `s:${sha256(session).slice(0, 32)}` : ip !== 'direct' ? `ip:${ip}` : null
  const checks: Array<[string, { count: number; windowMs: number }]> = [[`${route}:all`, SHARED_BOOK_LIMIT]]
  if (key) checks.unshift([`${route}:${key}`, BOOK_LIMIT])
  for (const [k, cfg] of checks) {
    const r = rateLimit(k, cfg.count, cfg.windowMs)
    if (!r.ok) throw new GuardError(429, 'Too many requests. Please wait a moment and try again.', { 'Retry-After': String(r.retryAfterSeconds) })
  }
}

export function guardResponse(error: GuardError): Response {
  return Response.json({ error: error.message }, { status: error.status, headers: { 'cache-control': 'no-store', ...error.headers } })
}
