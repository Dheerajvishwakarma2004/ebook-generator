// Password hashing, session tokens, cookies, CSRF and Origin checks. Server only.
import crypto from 'node:crypto'

// ===== Passwords (scrypt, random salt, constant-time compare) =====
// N=2^15, r=8, p=3 is one of the OWASP Password Storage Cheat Sheet scrypt settings
// (32 MiB, same cost as N=2^17/p=1 with less memory per login). Older hashes made with
// N=2^14/p=1 still verify and are upgraded on the next successful login (needsRehash).
// The async scrypt runs on the libuv thread pool, so logins do not block the event loop.
const SCRYPT = { N: 32768, r: 8, p: 3, keylen: 64 }
const SCRYPT_MAXMEM = 128 * 1024 * 1024
// Upper bounds for parameters read back from the database (a tampered row must not
// be able to make one verification allocate gigabytes)
const MAX_N = 1 << 20
const MAX_P = 16

function scrypt(password: string, salt: Buffer, keylen: number, opts: { N: number; r: number; p: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, { ...opts, maxmem: SCRYPT_MAXMEM }, (err, key) => (err ? reject(err) : resolve(key)))
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16)
  const hash = await scrypt(password, salt, SCRYPT.keylen, SCRYPT)
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$')
}

function parseHash(stored: string) {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])]
  if (![N, r, p].every(Number.isInteger) || N < 2 || N > MAX_N || (N & (N - 1)) !== 0 || r < 1 || r > 32 || p < 1 || p > MAX_P) return null
  const salt = Buffer.from(parts[4], 'base64')
  const expected = Buffer.from(parts[5], 'base64')
  if (salt.length < 16 || expected.length < 32 || expected.length > 128) return null
  return { N, r, p, salt, expected }
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseHash(stored)
  if (!parsed) return false
  let actual: Buffer
  try {
    actual = await scrypt(password, parsed.salt, parsed.expected.length, parsed)
  } catch {
    return false
  }
  return actual.length === parsed.expected.length && crypto.timingSafeEqual(actual, parsed.expected)
}

/** True when the stored hash uses parameters other than the current ones. */
export function needsRehash(stored: string): boolean {
  const parsed = parseHash(stored)
  return !parsed || parsed.N !== SCRYPT.N || parsed.r !== SCRYPT.r || parsed.p !== SCRYPT.p || parsed.expected.length !== SCRYPT.keylen
}

// A hash of a random password, used to keep login timing equal for unknown emails
let dummyHash: Promise<string> | null = null
export async function verifyAgainstDummy(password: string) {
  dummyHash ??= hashPassword(crypto.randomBytes(16).toString('hex'))
  await verifyPassword(password, await dummyHash)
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
