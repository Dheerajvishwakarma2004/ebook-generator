// Password hashing, session tokens, cookies, CSRF and Origin checks. Server only.
import crypto from 'node:crypto'

// ===== Passwords (scrypt, random salt, constant-time compare) =====
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 }

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p })
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$')
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])]
  if (![N, r, p].every(Number.isInteger)) return false
  const salt = Buffer.from(parts[4], 'base64')
  const expected = Buffer.from(parts[5], 'base64')
  if (expected.length === 0) return false
  let actual: Buffer
  try {
    actual = crypto.scryptSync(password, salt, expected.length, { N, r, p })
  } catch {
    return false
  }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
}

// A hash of a random password, used to keep login timing equal for unknown emails
let dummyHash: string | null = null
export function verifyAgainstDummy(password: string) {
  dummyHash ??= hashPassword(crypto.randomBytes(16).toString('hex'))
  verifyPassword(password, dummyHash)
}

// ===== Tokens =====
export function newToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url')
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export function newId(): string {
  // 20 hex chars: alphanumeric, matches the id format the library page accepts
  return crypto.randomBytes(10).toString('hex')
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb)
}

// ===== Cookies =====
export const SESSION_COOKIE = 'ebook_session'
export const CSRF_COOKIE = 'ebook_csrf'
export const CSRF_HEADER = 'x-csrf-token'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

function secureFlag(): boolean {
  const override = process.env.CUSTOM_COOKIE_SECURE
  if (override === 'true') return true
  if (override === 'false') return false
  return process.env.NODE_ENV === 'production'
}

function safeCookieDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const name = part.slice(0, i).trim()
    if (name && !(name in out)) out[name] = safeCookieDecode(part.slice(i + 1).trim())
  }
  return out
}

export function sessionCookie(token: string, maxAgeSeconds = SESSION_TTL_MS / 1000): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag() ? '; Secure' : ''}`
}

export function clearSessionCookie(): string {
  return sessionCookie('', 0)
}

// The CSRF cookie must be readable by client JS (double-submit), so it is not HttpOnly.
export function csrfCookie(token: string): string {
  return `${CSRF_COOKIE}=${token}; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secureFlag() ? '; Secure' : ''}`
}

// ===== CSRF + Origin =====
export const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** Double-submit check: header must equal the CSRF cookie. */
export function checkCsrf(request: Request): boolean {
  const cookie = parseCookies(request.headers.get('cookie'))[CSRF_COOKIE]
  const header = request.headers.get(CSRF_HEADER)
  return !!cookie && !!header && safeEqual(cookie, header)
}

/** Origin (or Referer) must match this server or CUSTOM_ALLOWED_ORIGINS. */
export function checkOrigin(request: Request): boolean {
  let source = request.headers.get('origin')
  if (!source) {
    const referer = request.headers.get('referer')
    if (!referer) return false
    try {
      source = new URL(referer).origin
    } catch {
      return false
    }
  }
  if (source === 'null') return false
  const allowed = new Set<string>([new URL(request.url).origin])
  for (const o of (process.env.CUSTOM_ALLOWED_ORIGINS ?? '').split(',')) {
    if (o.trim()) allowed.add(o.trim())
  }
  return allowed.has(source)
}

export function clientIp(request: Request): string {
  if (process.env.CUSTOM_TRUST_PROXY === 'true') {
    const fwd = request.headers.get('x-forwarded-for')
    if (fwd) return fwd.split(',')[0].trim()
  }
  // Without a trusted proxy header the real client is unknown. Callers skip per-address
  // limits for 'direct' so one shared bucket cannot lock everyone out.
  return 'direct'
}
