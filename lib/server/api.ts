// Request handler for the custom backend (mounted at /api/backend/**).
// Server only. Authorization replicates firestore.rules; the table below maps each
// rule to the route that enforces it (kept for docs/SECURITY.md).
//
// | firestore.rules                                   | Route                                   | Enforcement |
// |---------------------------------------------------|-----------------------------------------|-------------|
// | users read: owner only                            | GET users/:uid                          | uid must equal session user, else 404 |
// | users create: free/standard/0 earnings            | POST auth/signup                        | server sets accountType, tier, totalEarnings |
// | users update: hasOnly editable keys               | PATCH users/:uid                        | EDITABLE_USER_FIELDS whitelist, else 403 |
// | users delete: false                               | (no route)                              | |
// | userDrafts read/write/delete: owner               | GET/PUT/DELETE drafts/me                | keyed by session user id |
// | userProjects read/update/delete: owner            | GET/PATCH/DELETE projects/:id           | owner only, else 404; userId immutable |
// | userProjects create: userId == auth.uid           | POST projects                           | userId taken from session |
// | templates read: published or creator              | GET templates, GET templates/:id        | signed in; unpublished only for creator |
// | templates create: creator, unpublished, 0 usage,  | POST templates                          | validateTemplate(): share cap, fonts/color |
// |   share 0..70, validStyle, ai needs premium       |                                         | regex, source 'ai' needs premium |
// | templates update (creator): immutable creatorId,  | PATCH templates/:id, POST .../publish,  | creator only; creatorId/usageCount changes |
// |   usageCount; share 0..70; validStyle             |   POST .../unpublish                    | rejected with 403 |
// | templates update (usage counter bump)             | POST projects                           | counted server side, once per project id |
// | templates delete: creator and unpublished         | DELETE templates/:id                    | |
// | usage read: creator or user                       | GET templates/:id/usage                 | |
// | usage create: only with a project, once, not own  | POST projects                           | INSERT OR IGNORE on uid_projectId |
// | suggestions read: suggester or creator            | GET templates/:id/suggestions?as=       | filtered by session user |
// | suggestions create: published, not creator        | POST templates/:id/suggestions          | |
// | suggestions update: creator, pending only         | POST templates/:id/suggestions/:sid/resolve | one transaction with the template patch |
// | suggestions delete: suggester, pending only       | DELETE templates/:id/suggestions/:sid   | |
// | revenue: read-only for creator                    | (not stored; estimated client side)     | |
import { getBackend } from '@/lib/backend/provider'
import type { SQLOutputValue } from 'node:sqlite'
import { getDb, transaction } from './db'
import { rateLimit } from './rate-limit'
import {
  CSRF_COOKIE,
  MUTATING_METHODS,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  checkCsrf,
  checkOrigin,
  clearSessionCookie,
  clientIp,
  csrfCookie,
  hashPassword,
  newId,
  newToken,
  parseCookies,
  sessionCookie,
  sha256,
  verifyAgainstDummy,
  verifyPassword,
} from './security'
import { MAX_REVENUE_SHARE } from '../revenue'
import { COVER_STYLES } from '../compile-validate'
import { sanitizePatch, isEmptyPatch } from '../suggestion-patch'
import { normalizeSuggestionInput } from '../backend/shared'

// ===== Types =====
type Json = Record<string, unknown>
type Row = Record<string, SQLOutputValue>

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public headers: Record<string, string> = {}
  ) {
    super(message)
  }
}

interface SessionUser {
  uid: string
  email: string
  displayName: string
  accountType: string
}

interface Ctx {
  request: Request
  params: Record<string, string>
  query: URLSearchParams
  user: SessionUser | null
  cookies: string[]
}

type Handler = (ctx: Ctx) => Promise<unknown> | unknown

// ===== Limits =====
const AUTH_BODY_LIMIT = 8 * 1024
const DEFAULT_BODY_LIMIT = 2 * 1024 * 1024
const WRITE_LIMIT = { count: 120, windowMs: 60_000 }
const LOGIN_LIMIT = { count: 10, windowMs: 15 * 60_000 }
const SIGNUP_LIMIT = { count: 5, windowMs: 60 * 60_000 }
const RESET_LIMIT = { count: 5, windowMs: 60 * 60_000 }
const IP_FACTOR = 5 // per-IP ceilings are this many times the per-identity ones

// ===== Validators mirroring firestore.rules =====
const FONT_RE = /^[A-Za-z0-9 ,_-]{1,100}$/
const COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
export const EDITABLE_USER_FIELDS = ['displayName', 'photoURL', 'bio', 'premiumInterest', 'onboardingCompleted'] as const

const TEMPLATE_CLIENT_FIELDS = new Set([
  'creatorName', 'name', 'description', 'category', 'coverStyle', 'fonts', 'accentColor', 'accentBg',
  'defaultContent', 'latex', 'source', 'elementPositions', 'tags', 'isPublished', 'revenuePercentage',
])
// Accepted but ignored: the server owns them.
const TEMPLATE_IGNORED_FIELDS = new Set(['id', 'createdAt', 'updatedAt', 'version', 'lastUsageProjectId'])
const TEMPLATE_DATA_FIELDS = [
  'creatorName', 'name', 'description', 'category', 'coverStyle', 'fonts', 'accentColor', 'accentBg',
  'defaultContent', 'latex', 'source', 'elementPositions', 'tags',
]
const PROJECT_FIELDS = new Set([
  'title', 'author', 'subtitle', 'chapters', 'customizations', 'elementPositions', 'status', 'templateSource', 'templateId',
])
const PROJECT_IGNORED_FIELDS = new Set(['id', 'createdAt', 'updatedAt'])

function bad(message: string, status = 400, code?: string): never {
  throw new HttpError(status, message, code)
}

function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function str(v: unknown, name: string, max: number, opts: { min?: number; optional?: boolean } = {}): string {
  if (v === undefined && opts.optional) return ''
  if (typeof v !== 'string') bad(`${name} must be a string`)
  if (v.length > max) bad(`${name} is too long`)
  if ((opts.min ?? 0) > 0 && v.trim().length < (opts.min as number)) bad(`${name} is required`)
  return v
}

function validateTemplate(t: Json, isPremium: boolean) {
  str(t.name, 'name', 100, { min: 1 })
  str(t.description, 'description', 2000, { optional: true })
  str(t.category, 'category', 100, { optional: true })
  if (typeof t.coverStyle !== 'string' || !(COVER_STYLES as readonly string[]).includes(t.coverStyle)) bad('Invalid coverStyle')
  // validStyle() in firestore.rules
  const fonts = t.fonts
  if (!isObject(fonts) || typeof fonts.heading !== 'string' || typeof fonts.body !== 'string') bad('fonts.heading and fonts.body are required')
  if (!FONT_RE.test(fonts.heading) || !FONT_RE.test(fonts.body)) bad('Invalid font name')
  if (typeof t.accentColor !== 'string' || !COLOR_RE.test(t.accentColor)) bad('Invalid accentColor')
  if (t.accentBg !== undefined) str(t.accentBg, 'accentBg', 200)
  const rev = t.revenuePercentage
  if (typeof rev !== 'number' || !Number.isFinite(rev) || rev < 0 || rev > MAX_REVENUE_SHARE) {
    bad(`Revenue share must be between 0 and ${MAX_REVENUE_SHARE}`)
  }
  if (!isObject(t.defaultContent)) bad('defaultContent is required')
  if (t.tags !== undefined && (!Array.isArray(t.tags) || t.tags.length > 50 || t.tags.some((x) => typeof x !== 'string' || x.length > 100))) {
    bad('Invalid tags')
  }
  if (t.source !== undefined && !['builder', 'latex', 'ai'].includes(t.source as string)) bad('Invalid source')
  // isAllowedSource() in firestore.rules
  if ((t.source ?? 'builder') === 'ai' && !isPremium) bad('Premium account required for this template source', 403)
}

// ===== Row mappers =====
function toProfile(r: Row) {
  return {
    uid: r.uid,
    email: r.email,
    displayName: r.display_name,
    photoURL: r.photo_url ?? '',
    accountType: r.account_type,
    tier: r.tier,
    totalEarnings: r.total_earnings,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    onboardingCompleted: !!r.onboarding_completed,
    ...(r.bio != null ? { bio: r.bio } : {}),
    ...(r.premium_interest != null ? { premiumInterest: !!r.premium_interest } : {}),
  }
}

function toAuthUser(r: Row) {
  return {
    uid: r.uid,
    email: r.email,
    displayName: r.display_name,
    photoURL: r.photo_url || null,
    emailVerified: false,
  }
}

function toTemplate(r: Row) {
  return {
    ...(JSON.parse(r.data as string) as Json),
    id: r.id,
    creatorId: r.creator_id,
    isPublished: !!r.is_published,
    usageCount: r.usage_count,
    revenuePercentage: r.revenue_percentage,
    version: r.version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function toProject(r: Row) {
  return {
    ...(JSON.parse(r.data as string) as Json),
    id: r.id,
    userId: r.user_id,
    templateId: r.template_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function toSuggestion(r: Row) {
  return {
    id: r.id,
    templateId: r.template_id,
    suggestedBy: r.suggested_by,
    suggestedByName: r.suggested_by_name ?? undefined,
    creatorId: r.creator_id,
    title: r.title,
    description: r.description,
    changes: r.changes,
    ...(r.patch ? { patch: JSON.parse(r.patch as string) } : {}),
    status: r.status,
    createdAt: r.created_at,
    ...(r.resolved_at != null ? { resolvedAt: r.resolved_at } : {}),
  }
}

// ===== Helpers =====
function need(ctx: Ctx): SessionUser {
  if (!ctx.user) throw new HttpError(401, 'Sign in required', 'unauthenticated')
  return ctx.user
}

async function readJson(request: Request, limit: number): Promise<Json> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > limit) throw new HttpError(413, 'Request body too large')
  const text = await request.text()
  if (Buffer.byteLength(text) > limit) throw new HttpError(413, 'Request body too large')
  let parsed: unknown
  try {
    parsed = JSON.parse(text || '{}')
  } catch {
    throw new HttpError(400, 'Invalid JSON')
  }
  if (!isObject(parsed)) throw new HttpError(400, 'Body must be a JSON object')
  return parsed
}

function findSession(request: Request): { user: SessionUser; tokenHash: string } | null {
  const token = parseCookies(request.headers.get('cookie'))[SESSION_COOKIE]
  if (!token) return null
  const tokenHash = sha256(token)
  const db = getDb()
  const row = db
    .prepare(
      `SELECT s.expires_at, u.uid, u.email, u.display_name, u.account_type
       FROM sessions s JOIN users u ON u.uid = s.user_id WHERE s.token_hash = ?`
    )
    .get(tokenHash) as Row | undefined
  if (!row) return null
  if ((row.expires_at as number) <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
    return null
  }
  return {
    tokenHash,
    user: {
      uid: row.uid as string,
      email: row.email as string,
      displayName: row.display_name as string,
      accountType: row.account_type as string,
    },
  }
}

/** Create a fresh session (and CSRF token) and queue the cookies. */
function startSession(ctx: Ctx, userId: string) {
  const db = getDb()
  const now = Date.now()
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now)
  const old = parseCookies(ctx.request.headers.get('cookie'))[SESSION_COOKIE]
  if (old) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(old))
  const token = newToken()
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    sha256(token),
    userId,
    now,
    now + SESSION_TTL_MS
  )
  ctx.cookies.push(sessionCookie(token), csrfCookie(newToken()))
}

function limitOrThrow(key: string, cfg: { count: number; windowMs: number }) {
  const r = rateLimit(key, cfg.count, cfg.windowMs)
  if (!r.ok) {
    throw new HttpError(429, 'Too many attempts. Please wait a moment and try again.', 'auth/too-many-requests', {
      'Retry-After': String(r.retryAfterSeconds),
    })
  }
}

function authError(status: number, code: string, message: string): never {
  throw new HttpError(status, message, code)
}

function getTemplateRow(id: string): Row | undefined {
  return getDb().prepare('SELECT * FROM templates WHERE id = ?').get(id) as Row | undefined
}

/** Template visible to this user (published, or own). Otherwise behaves as missing. */
function visibleTemplate(user: SessionUser, id: string): Row {
  const row = getTemplateRow(id)
  if (!row || (!row.is_published && row.creator_id !== user.uid)) bad('Template not found', 404)
  return row
}

/** Template the user owns. Published templates of others answer 403, hidden ones 404. */
function ownTemplate(user: SessionUser, id: string): Row {
  const row = visibleTemplate(user, id)
  if (row.creator_id !== user.uid) bad('Only the creator can do this', 403)
  return row
}

function writeTemplate(db: ReturnType<typeof getDb>, id: string, t: Json, extra: { isPublished: boolean; version: number }) {
  const data: Json = {}
  for (const k of TEMPLATE_DATA_FIELDS) if (t[k] !== undefined) data[k] = t[k]
  db.prepare(
    `UPDATE templates SET is_published = ?, revenue_percentage = ?, version = ?, updated_at = ?, data = ? WHERE id = ?`
  ).run(extra.isPublished ? 1 : 0, t.revenuePercentage as number, extra.version, Date.now(), JSON.stringify(data), id)
}

/** Merge a creator's patch into a template row, validate the result like the rules do. */
function applyTemplateUpdate(user: SessionUser, id: string, body: Json, forced: Json = {}) {
  return transaction((db) => {
    const row = ownTemplate(user, id)
    const current = toTemplate(row) as Json
    for (const key of Object.keys(body)) {
      if (key === 'creatorId') {
        if (body.creatorId !== current.creatorId) bad('creatorId cannot be changed', 403)
        continue
      }
      if (key === 'usageCount') {
        if (body.usageCount !== current.usageCount) bad('usageCount cannot be changed', 403)
        continue
      }
      if (TEMPLATE_IGNORED_FIELDS.has(key)) continue
      if (!TEMPLATE_CLIENT_FIELDS.has(key)) bad(`Unknown field: ${key}`)
    }
    const merged: Json = { ...current }
    for (const k of TEMPLATE_CLIENT_FIELDS) if (body[k] !== undefined) merged[k] = body[k]
    Object.assign(merged, forced)
    if (typeof merged.isPublished !== 'boolean') bad('isPublished must be a boolean')
    validateTemplate(merged, user.accountType === 'premium')
    writeTemplate(db, id, merged, {
      isPublished: merged.isPublished as boolean,
      version: row.version as number,
    })
    return toTemplate(getTemplateRow(id) as Row)
  })
}

// ===== Route table =====
const routes: Array<{ method: string; pattern: string[]; handler: Handler }> = []
function route(method: string, pattern: string, handler: Handler) {
  routes.push({ method, pattern: pattern.split('/'), handler })
}

// ----- Health / CSRF -----
route('GET', 'health', () => {
  getDb().prepare('SELECT 1').get()
  return { ok: true, backend: 'custom' }
})

route('GET', 'csrf', (ctx) => ({ csrfToken: ensureCsrf(ctx) }))

function ensureCsrf(ctx: Ctx): string {
  let token = parseCookies(ctx.request.headers.get('cookie'))[CSRF_COOKIE]
  if (!token) {
    token = newToken()
    ctx.cookies.push(csrfCookie(token))
  }
  return token
}

// ----- Auth -----
route('POST', 'auth/signup', async (ctx) => {
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const ip = clientIp(ctx.request)
  limitOrThrow(`signup:${ip}:${email}`, SIGNUP_LIMIT)
  if (ip !== 'direct') limitOrThrow(`signup-ip:${ip}`, { ...SIGNUP_LIMIT, count: SIGNUP_LIMIT.count * IP_FACTOR })
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) authError(400, 'auth/invalid-email', 'Invalid email')
  const password = body.password
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    authError(400, 'auth/weak-password', 'Password must be 6 to 128 characters')
  }
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
  if (displayName.length < 1 || displayName.length > 100) bad('Name must be 1 to 100 characters')

  const db = getDb()
  const uid = newId()
  const now = Date.now()
  const hash = hashPassword(password)
  try {
    db.prepare(
      `INSERT INTO users (uid, email, display_name, photo_url, onboarding_completed, account_type, tier,
         total_earnings, password_hash, created_at, updated_at)
       VALUES (?, ?, ?, '', 0, 'free', 'standard', 0, ?, ?, ?)`
    ).run(uid, email, displayName, hash, now, now)
  } catch (error) {
    if (error instanceof Error && /UNIQUE/i.test(error.message)) {
      authError(409, 'auth/email-already-in-use', 'An account with this email already exists.')
    }
    throw error
  }
  startSession(ctx, uid)
  const row = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as Row
  return { user: toAuthUser(row), profile: toProfile(row) }
})

route('POST', 'auth/login', async (ctx) => {
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const ip = clientIp(ctx.request)
  limitOrThrow(`login:${ip}:${email}`, LOGIN_LIMIT)
  if (ip !== 'direct') limitOrThrow(`login-ip:${ip}`, { ...LOGIN_LIMIT, count: LOGIN_LIMIT.count * IP_FACTOR })
  if (!email || !password || password.length > 128) {
    authError(400, 'auth/invalid-credential', 'Invalid email or password.')
  }
  const row = getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as Row | undefined
  if (!row) {
    verifyAgainstDummy(password)
    authError(401, 'auth/invalid-credential', 'Invalid email or password.')
  }
  if (!verifyPassword(password, row.password_hash as string)) {
    authError(401, 'auth/invalid-credential', 'Invalid email or password.')
  }
  startSession(ctx, row.uid as string)
  getDb().prepare('UPDATE users SET updated_at = ? WHERE uid = ?').run(Date.now(), row.uid)
  return { user: toAuthUser(row), profile: toProfile(row) }
})

route('POST', 'auth/logout', (ctx) => {
  const token = parseCookies(ctx.request.headers.get('cookie'))[SESSION_COOKIE]
  if (token) getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token))
  ctx.cookies.push(clearSessionCookie(), csrfCookie(newToken()))
  return { ok: true }
})

route('GET', 'auth/me', (ctx) => {
  ensureCsrf(ctx)
  if (!ctx.user) return { user: null, profile: null }
  const row = getDb().prepare('SELECT * FROM users WHERE uid = ?').get(ctx.user.uid) as Row
  return { user: toAuthUser(row), profile: toProfile(row) }
})

route('POST', 'auth/password-reset-request', async (ctx) => {
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const ip = clientIp(ctx.request)
  limitOrThrow(`reset:${ip}:${email}`, RESET_LIMIT)
  if (ip !== 'direct') limitOrThrow(`reset-ip:${ip}`, { ...RESET_LIMIT, count: RESET_LIMIT.count * IP_FACTOR })
  // Reset is not implemented: no token is stored and no email is sent, so nothing accumulates.
  // Same answer whether or not the account exists
  return { ok: true }
})

// ----- Users -----
route('GET', 'users/:uid', (ctx) => {
  const user = need(ctx)
  if (ctx.params.uid !== user.uid) bad('Profile not found', 404)
  const row = getDb().prepare('SELECT * FROM users WHERE uid = ?').get(user.uid) as Row | undefined
  if (!row) bad('Profile not found', 404)
  return toProfile(row)
})

route('PATCH', 'users/:uid', async (ctx) => {
  const user = need(ctx)
  if (ctx.params.uid !== user.uid) bad('You can only edit your own profile', 403)
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  const sets: string[] = []
  const values: Array<string | number> = []
  for (const [key, value] of Object.entries(body)) {
    if (key === 'updatedAt') continue
    if (!(EDITABLE_USER_FIELDS as readonly string[]).includes(key)) bad(`Field not editable: ${key}`, 403)
    switch (key) {
      case 'displayName': {
        const v = str(value, key, 100, { min: 1 }).trim()
        sets.push('display_name = ?'); values.push(v)
        break
      }
      case 'photoURL': {
        const v = str(value, key, 2048)
        if (v && !/^https?:\/\//i.test(v)) bad('photoURL must be an http(s) URL')
        sets.push('photo_url = ?'); values.push(v)
        break
      }
      case 'bio':
        sets.push('bio = ?'); values.push(str(value, key, 1000))
        break
      case 'premiumInterest':
      case 'onboardingCompleted':
        if (typeof value !== 'boolean') bad(`${key} must be a boolean`)
        sets.push(`${key === 'premiumInterest' ? 'premium_interest' : 'onboarding_completed'} = ?`)
        values.push(value ? 1 : 0)
        break
    }
  }
  sets.push('updated_at = ?'); values.push(Date.now())
  getDb().prepare(`UPDATE users SET ${sets.join(', ')} WHERE uid = ?`).run(...values, user.uid)
  return { ok: true }
})

// ----- Templates -----
route('GET', 'templates', (ctx) => {
  const user = need(ctx)
  const db = getDb()
  if (ctx.query.get('mine')) {
    const rows = db.prepare('SELECT * FROM templates WHERE creator_id = ? ORDER BY created_at DESC').all(user.uid) as Row[]
    return { templates: rows.map(toTemplate) }
  }
  const limit = Math.min(Math.max(Number(ctx.query.get('limit')) || 50, 1), 200)
  const rows = db
    .prepare('SELECT * FROM templates WHERE is_published = 1 ORDER BY usage_count DESC, created_at DESC LIMIT ?')
    .all(limit) as Row[]
  return { templates: rows.map(toTemplate) }
})

route('GET', 'templates/:id', (ctx) => toTemplate(visibleTemplate(need(ctx), ctx.params.id)))

route('POST', 'templates', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, DEFAULT_BODY_LIMIT)
  for (const key of Object.keys(body)) {
    if (key === 'creatorId') {
      if (body.creatorId !== user.uid) bad('creatorId must be the signed-in user', 403)
    } else if (key === 'usageCount') {
      if (body.usageCount !== 0) bad('New templates start with no usage', 403)
    } else if (key === 'isPublished') {
      if (body.isPublished !== false) bad('New templates start unpublished', 403)
    } else if (!TEMPLATE_CLIENT_FIELDS.has(key) && !TEMPLATE_IGNORED_FIELDS.has(key)) {
      bad(`Unknown field: ${key}`)
    }
  }
  validateTemplate(body, user.accountType === 'premium')
  const id = newId()
  const now = Date.now()
  const data: Json = {}
  for (const k of TEMPLATE_DATA_FIELDS) if (body[k] !== undefined) data[k] = body[k]
  getDb()
    .prepare(
      `INSERT INTO templates (id, creator_id, is_published, usage_count, revenue_percentage, version, created_at, updated_at, data)
       VALUES (?, ?, 0, 0, ?, 1, ?, ?, ?)`
    )
    .run(id, user.uid, body.revenuePercentage as number, now, now, JSON.stringify(data))
  return { id }
})

route('PATCH', 'templates/:id', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, DEFAULT_BODY_LIMIT)
  applyTemplateUpdate(user, ctx.params.id, body)
  return { ok: true }
})

route('POST', 'templates/:id/publish', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  applyTemplateUpdate(user, ctx.params.id, {}, { isPublished: true, revenuePercentage: body.revenuePercentage })
  return { ok: true }
})

route('POST', 'templates/:id/unpublish', (ctx) => {
  applyTemplateUpdate(need(ctx), ctx.params.id, {}, { isPublished: false })
  return { ok: true }
})

route('DELETE', 'templates/:id', (ctx) => {
  const user = need(ctx)
  transaction((db) => {
    const row = ownTemplate(user, ctx.params.id)
    if (row.is_published) bad('Unpublish the template before deleting it', 403)
    db.prepare('DELETE FROM templates WHERE id = ?').run(ctx.params.id)
  })
  return { ok: true }
})

route('GET', 'templates/:id/usage', (ctx) => {
  const user = need(ctx)
  visibleTemplate(user, ctx.params.id)
  const rows = getDb()
    .prepare('SELECT * FROM template_usage WHERE template_id = ? AND (creator_id = ? OR user_id = ?) ORDER BY used_at DESC')
    .all(ctx.params.id, user.uid, user.uid) as Row[]
  return {
    usage: rows.map((r) => ({
      id: r.id, templateId: r.template_id, userId: r.user_id, creatorId: r.creator_id, ebookTitle: r.ebook_title, usedAt: r.used_at,
    })),
  }
})

// ----- Projects -----
function validateProject(p: Json) {
  if (p.title !== undefined) str(p.title, 'title', 300)
  if (p.author !== undefined) str(p.author, 'author', 300)
  if (p.subtitle !== undefined) str(p.subtitle, 'subtitle', 300)
  if (p.chapters !== undefined && (!Array.isArray(p.chapters) || p.chapters.length > 500)) bad('Invalid chapters')
  if (p.status !== undefined && p.status !== 'draft' && p.status !== 'published') bad('Invalid status')
  if (p.templateSource !== undefined && p.templateSource !== 'builtin' && p.templateSource !== 'user') bad('Invalid templateSource')
  if (p.customizations !== undefined && !isObject(p.customizations)) bad('Invalid customizations')
  if (p.elementPositions !== undefined && !isObject(p.elementPositions)) bad('Invalid elementPositions')
}

function ownProject(user: SessionUser, id: string): Row {
  const row = getDb().prepare('SELECT * FROM user_projects WHERE id = ?').get(id) as Row | undefined
  if (!row || row.user_id !== user.uid) bad('Project not found', 404)
  return row
}

route('GET', 'projects', (ctx) => {
  const rows = getDb()
    .prepare('SELECT * FROM user_projects WHERE user_id = ? ORDER BY updated_at DESC')
    .all(need(ctx).uid) as Row[]
  return { projects: rows.map(toProject) }
})

route('GET', 'projects/:id', (ctx) => toProject(ownProject(need(ctx), ctx.params.id)))

route('POST', 'projects', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, DEFAULT_BODY_LIMIT)
  for (const key of Object.keys(body)) {
    if (key === 'userId') {
      if (body.userId !== user.uid) bad('userId must be the signed-in user', 403)
    } else if (!PROJECT_FIELDS.has(key) && !PROJECT_IGNORED_FIELDS.has(key)) bad(`Unknown field: ${key}`)
  }
  const templateId = str(body.templateId, 'templateId', 100, { min: 1 })
  validateProject(body)
  const id = newId()
  const now = Date.now()
  const data: Json = {}
  for (const k of PROJECT_FIELDS) if (k !== 'templateId' && body[k] !== undefined) data[k] = body[k]

  transaction((db) => {
    db.prepare('INSERT INTO user_projects (id, user_id, template_id, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?, ?)').run(
      id, user.uid, templateId, now, now, JSON.stringify(data)
    )
    // Usage is counted here and only here: the first (and only) time this project id
    // is created from a published template owned by someone else.
    const tpl = getTemplateRow(templateId)
    if (tpl && tpl.is_published && tpl.creator_id !== user.uid) {
      const res = db
        .prepare(
          `INSERT OR IGNORE INTO template_usage (id, template_id, user_id, creator_id, project_id, ebook_title, used_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(`${user.uid}_${id}`, templateId, user.uid, tpl.creator_id, id, String(data.title ?? ''), now)
      if (Number(res.changes) > 0) {
        db.prepare('UPDATE templates SET usage_count = usage_count + 1 WHERE id = ?').run(templateId)
      }
    }
  })
  return { id }
})

route('PATCH', 'projects/:id', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, DEFAULT_BODY_LIMIT)
  const row = ownProject(user, ctx.params.id)
  for (const key of Object.keys(body)) {
    if (key === 'userId') {
      if (body.userId !== user.uid) bad('userId cannot be changed', 403)
    } else if (!PROJECT_FIELDS.has(key) && !PROJECT_IGNORED_FIELDS.has(key)) bad(`Unknown field: ${key}`)
  }
  validateProject(body)
  const data = JSON.parse(row.data as string) as Json
  for (const k of PROJECT_FIELDS) if (k !== 'templateId' && body[k] !== undefined) data[k] = body[k]
  const templateId = typeof body.templateId === 'string' && body.templateId ? body.templateId.slice(0, 100) : row.template_id
  getDb()
    .prepare('UPDATE user_projects SET template_id = ?, updated_at = ?, data = ? WHERE id = ?')
    .run(templateId as string, Date.now(), JSON.stringify(data), ctx.params.id)
  return { ok: true }
})

route('DELETE', 'projects/:id', (ctx) => {
  ownProject(need(ctx), ctx.params.id)
  // Usage logs are kept so creator statistics stay accurate
  getDb().prepare('DELETE FROM user_projects WHERE id = ?').run(ctx.params.id)
  return { ok: true }
})

// ----- Drafts -----
route('GET', 'drafts/me', (ctx) => {
  const row = getDb().prepare('SELECT ebook FROM user_drafts WHERE user_id = ?').get(need(ctx).uid) as Row | undefined
  return { ebook: row ? JSON.parse(row.ebook as string) : null }
})

route('PUT', 'drafts/me', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, DEFAULT_BODY_LIMIT)
  if (!isObject(body.ebook)) bad('ebook is required')
  getDb()
    .prepare(
      `INSERT INTO user_drafts (user_id, ebook, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET ebook = excluded.ebook, updated_at = excluded.updated_at`
    )
    .run(user.uid, JSON.stringify(body.ebook), Date.now())
  return { ok: true }
})

route('DELETE', 'drafts/me', (ctx) => {
  getDb().prepare('DELETE FROM user_drafts WHERE user_id = ?').run(need(ctx).uid)
  return { ok: true }
})

// ----- Suggestions -----
route('GET', 'suggestions/pending-counts', (ctx) => {
  const rows = getDb()
    .prepare("SELECT template_id, COUNT(*) AS n FROM suggestions WHERE creator_id = ? AND status = 'pending' GROUP BY template_id")
    .all(need(ctx).uid) as Row[]
  const counts: Record<string, number> = {}
  for (const r of rows) counts[r.template_id as string] = Number(r.n)
  return { counts }
})

route('GET', 'templates/:id/suggestions', (ctx) => {
  const user = need(ctx)
  const column = ctx.query.get('as') === 'creator' ? 'creator_id' : 'suggested_by'
  const rows = getDb()
    .prepare(`SELECT * FROM suggestions WHERE template_id = ? AND ${column} = ? ORDER BY created_at DESC`)
    .all(ctx.params.id, user.uid) as Row[]
  return { suggestions: rows.map(toSuggestion) }
})

route('POST', 'templates/:id/suggestions', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, 64 * 1024)
  let input
  try {
    input = normalizeSuggestionInput({
      title: str(body.title, 'title', 1000),
      description: str(body.description, 'description', 5000),
      changes: str(body.changes ?? '', 'changes', 10000),
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    bad(error instanceof Error ? error.message : 'Invalid suggestion')
  }
  const tpl = getTemplateRow(ctx.params.id)
  if (!tpl || !tpl.is_published) bad('Template not found', 404)
  if (tpl.creator_id === user.uid) bad('You cannot suggest changes to your own template', 403)
  const patch = sanitizePatch(body.patch)
  const id = newId()
  getDb()
    .prepare(
      `INSERT INTO suggestions (id, template_id, suggested_by, suggested_by_name, creator_id, title, description, changes, patch, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(
      id, ctx.params.id, user.uid, user.displayName || 'Anonymous', tpl.creator_id,
      input.title, input.description, input.changes, isEmptyPatch(patch) ? null : JSON.stringify(patch), Date.now()
    )
  return { id }
})

route('POST', 'templates/:id/suggestions/:sid/resolve', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  if (typeof body.approve !== 'boolean') bad('approve must be a boolean')
  const approve = body.approve
  transaction((db) => {
    const sug = db.prepare('SELECT * FROM suggestions WHERE id = ? AND template_id = ?').get(ctx.params.sid, ctx.params.id) as Row | undefined
    if (!sug || (sug.creator_id !== user.uid && sug.suggested_by !== user.uid)) bad('Suggestion not found', 404)
    if (sug.creator_id !== user.uid) bad('Only the template creator can resolve suggestions', 403)
    if (sug.status !== 'pending') bad('Suggestion was already resolved', 409)
    const now = Date.now()
    if (approve && sug.patch) {
      const patch = sanitizePatch(JSON.parse(sug.patch as string))
      if (!isEmptyPatch(patch)) {
        const tpl = getTemplateRow(ctx.params.id)
        if (!tpl) bad('Template not found', 404)
        const merged = toTemplate(tpl) as Json
        const { fonts, ...rest } = patch
        Object.assign(merged, rest)
        if (fonts) {
          const cur = merged.fonts as { heading: string; body: string }
          merged.fonts = { heading: fonts.heading ?? cur.heading, body: fonts.body ?? cur.body }
        }
        writeTemplate(db, ctx.params.id, merged, { isPublished: !!tpl.is_published, version: (tpl.version as number) + 1 })
      }
    }
    db.prepare('UPDATE suggestions SET status = ?, resolved_at = ? WHERE id = ?').run(approve ? 'approved' : 'rejected', now, sug.id)
  })
  return { ok: true }
})

route('DELETE', 'templates/:id/suggestions/:sid', (ctx) => {
  const user = need(ctx)
  transaction((db) => {
    const sug = db.prepare('SELECT * FROM suggestions WHERE id = ? AND template_id = ?').get(ctx.params.sid, ctx.params.id) as Row | undefined
    if (!sug || (sug.creator_id !== user.uid && sug.suggested_by !== user.uid)) bad('Suggestion not found', 404)
    if (sug.suggested_by !== user.uid) bad('Only the suggester can withdraw a suggestion', 403)
    if (sug.status !== 'pending') bad('Only pending suggestions can be withdrawn', 403)
    db.prepare('DELETE FROM suggestions WHERE id = ?').run(sug.id)
  })
  return { ok: true }
})

// ===== Dispatcher =====
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new HttpError(400, 'Malformed path encoding', 'bad-request')
  }
}

function match(pattern: string[], segments: string[]): Record<string, string> | null {
  if (pattern.length !== segments.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i].startsWith(':')) params[pattern[i].slice(1)] = safeDecode(segments[i])
    else if (pattern[i] !== segments[i]) return null
  }
  return params
}

function respond(data: unknown, status: number, cookies: string[], headers: Record<string, string> = {}): Response {
  const res = new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  })
  for (const c of cookies) res.headers.append('set-cookie', c)
  return res
}

export async function handleBackendRequest(request: Request): Promise<Response> {
  // The server follows the same NEXT_PUBLIC_BACKEND switch as the client. Respond with a
  // generic 404 when the built-in backend is not the configured one.
  if (getBackend() !== 'custom') {
    return Response.json({ error: 'Not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }
  const cookies: string[] = []
  try {
    const url = new URL(request.url)
    const marker = '/api/backend/'
    const at = url.pathname.indexOf(marker)
    const segments = (at >= 0 ? url.pathname.slice(at + marker.length) : '').split('/').filter(Boolean)
    const method = request.method.toUpperCase()

    const candidates = routes.map((r) => ({ r, params: match(r.pattern, segments) })).filter((c) => c.params)
    if (candidates.length === 0) throw new HttpError(404, 'Not found')
    const found = candidates.find((c) => c.r.method === method)
    if (!found) throw new HttpError(405, 'Method not allowed', undefined, { Allow: candidates.map((c) => c.r.method).join(', ') })

    if (MUTATING_METHODS.has(method)) {
      if (!checkOrigin(request)) throw new HttpError(403, 'Bad origin', 'bad-origin')
      if (!checkCsrf(request)) throw new HttpError(403, 'Missing or invalid CSRF token', 'csrf')
    }

    const session = findSession(request)
    const ctx: Ctx = { request, params: found.params as Record<string, string>, query: url.searchParams, user: session?.user ?? null, cookies }
    if (MUTATING_METHODS.has(method) && ctx.user) limitOrThrow(`write:${ctx.user.uid}`, WRITE_LIMIT)

    const result = await found.r.handler(ctx)
    return respond(result, 200, cookies)
  } catch (error) {
    if (error instanceof HttpError) {
      return respond({ error: { code: error.code ?? `http-${error.status}`, message: error.message } }, error.status, cookies, error.headers)
    }
    console.error('[custom-backend] unhandled error:', error instanceof Error ? error.message : 'unknown')
    return respond({ error: { code: 'internal', message: 'Internal server error' } }, 500, [])
  }
}
