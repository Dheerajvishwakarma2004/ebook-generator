// Request handler for the custom backend (mounted at /api/backend/**).
// Server only. Storage goes through the Store interface (lib/server/store), so the same
// handlers run on SQLite or PostgreSQL. Authorization replicates firestore.rules; the
// table below maps each rule to the route that enforces it (kept for docs/SECURITY.md).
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
// | templates create: creator, unpublished, 0 usage,  | POST templates                          | validateTemplate(): share fixed at 30, |
// |   fixed share, validStyle, ai needs premium       |                                         | fonts/color regex, 'ai' needs premium |
// | templates update (creator): immutable creatorId,  | PATCH templates/:id, POST .../publish,  | creator only; creatorId/usageCount changes |
// |   usageCount; share kept or 30; validStyle        |   POST .../unpublish                    | rejected with 403 |
// | templates update (usage counter bump)             | POST projects                           | counted server side, once per user |
// | templates delete: creator and unpublished         | DELETE templates/:id                    | |
// | usage read: creator or user                       | GET templates/:id/usage                 | |
// | usage create: only with a project, once per user, | POST projects                           | insertUsageIfFirst |
// |   not own template                                |                                         | |
// | suggestions read: suggester or creator            | GET templates/:id/suggestions?as=       | filtered by session user |
// | suggestions create: published, not creator        | POST templates/:id/suggestions          | |
// | suggestions update: creator, pending only         | POST templates/:id/suggestions/:sid/resolve | one transaction with the template patch |
// | suggestions delete: suggester, pending only       | DELETE templates/:id/suggestions/:sid   | |
// | revenue: read-only for creator                    | (not stored; payouts are a future feature) | |
import { getBackend } from '@/lib/backend/provider'
import { getStore, type Store, type StoreOps } from './store'
import type { Json, ProjectRecord, SuggestionRecord, TemplateRecord, UserRecord } from './store/types'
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
  needsRehash,
  newId,
  newToken,
  parseCookies,
  sessionCookie,
  sha256,
  verifyAgainstDummy,
  verifyPassword,
} from './security'
import { DEFAULT_REVENUE_SHARE, isAllowedRevenueShare } from '../revenue'
import { COVER_STYLES, LIMITS, parsePositions, parseStyle, validateBookContent } from '../compile-validate'
import { sanitizePatch, isEmptyPatch } from '../suggestion-patch'
import { normalizeSuggestionInput } from '../backend/shared'
import { MAX_LATEX_LENGTH } from '../latex'

// ===== Types =====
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
  store: Store
}

type Handler = (ctx: Ctx) => Promise<unknown> | unknown

// ===== Limits =====
const AUTH_BODY_LIMIT = 8 * 1024
// Book bodies: 2,000,000 characters of chapter text (LIMITS.totalContent) can take more
// bytes than characters in UTF-8, so the byte cap is higher than the character cap.
const BOOK_BODY_LIMIT = 4 * 1024 * 1024
const WRITE_LIMIT = { count: 120, windowMs: 60_000 }
const LOGIN_LIMIT = { count: 10, windowMs: 15 * 60_000 }
const SIGNUP_LIMIT = { count: 5, windowMs: 60 * 60_000 }
// Without a trusted proxy every client shares one address; cap total sign-ups instead
const SIGNUP_SHARED_LIMIT = { count: 100, windowMs: 60 * 60_000 }
const RESET_LIMIT = { count: 5, windowMs: 60 * 60_000 }
const IP_FACTOR = 5 // per-IP ceilings are this many times the per-identity ones
// Storage quotas per account (keep a single user from filling the database)
const MAX_PROJECTS_PER_USER = 500
const MAX_TEMPLATES_PER_USER = 200
const MAX_PENDING_SUGGESTIONS_PER_TEMPLATE = 5

// ===== Validators mirroring firestore.rules =====
const FONT_RE = /^[A-Za-z0-9 ,_-]{1,100}$/
const COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
// accentBg holds Tailwind class names for the library card gradient
const CLASS_LIST_RE = /^[a-z0-9 :/_.-]{0,200}$/
const TEMPLATE_ID_RE = /^[A-Za-z0-9_-]{1,100}$/
export const EDITABLE_USER_FIELDS = ['displayName', 'photoURL', 'bio', 'premiumInterest', 'onboardingCompleted'] as const

const TEMPLATE_CLIENT_FIELDS = new Set([
  'name', 'description', 'category', 'coverStyle', 'fonts', 'accentColor', 'accentBg',
  'defaultContent', 'latex', 'source', 'elementPositions', 'tags', 'isPublished', 'revenuePercentage',
])
// Accepted but ignored: the server owns them (creatorName is the creator's display name).
const TEMPLATE_IGNORED_FIELDS = new Set(['id', 'createdAt', 'updatedAt', 'version', 'lastUsageProjectId', 'creatorName'])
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

function positions(v: unknown, name: string): Json {
  const parsed = parsePositions(v)
  if ('error' in parsed) bad(`${name}: ${parsed.error}`)
  return parsed as Json
}

function chapters(v: unknown, name: string, requireChapters = false) {
  const r = validateBookContent(v, { requireChapters })
  if (!r.ok) bad(`${name}: ${r.error}`)
  return r.chapters
}

/** Validates a full template document and returns its normalised data fields. */
function validateTemplate(t: Json, isPremium: boolean): Json {
  str(t.name, 'name', 100, { min: 1 })
  str(t.description, 'description', 2000, { optional: true })
  str(t.category, 'category', 100, { optional: true })
  if (typeof t.coverStyle !== 'string' || !(COVER_STYLES as readonly string[]).includes(t.coverStyle)) bad('Invalid coverStyle')
  // validStyle() in firestore.rules
  const fonts = t.fonts
  if (!isObject(fonts) || typeof fonts.heading !== 'string' || typeof fonts.body !== 'string') bad('fonts.heading and fonts.body are required')
  if (!FONT_RE.test(fonts.heading) || !FONT_RE.test(fonts.body)) bad('Invalid font name')
  if (Object.keys(fonts).some((k) => k !== 'heading' && k !== 'body')) bad('fonts only accepts heading and body')
  if (typeof t.accentColor !== 'string' || !COLOR_RE.test(t.accentColor)) bad('Invalid accentColor')
  if (t.accentBg !== undefined && (typeof t.accentBg !== 'string' || !CLASS_LIST_RE.test(t.accentBg))) bad('Invalid accentBg')
  if (!isObject(t.defaultContent)) bad('defaultContent is required')
  const d = t.defaultContent
  const content = {
    title: str(d.title, 'defaultContent.title', LIMITS.title, { optional: true }),
    author: str(d.author, 'defaultContent.author', LIMITS.author, { optional: true }),
    subtitle: str(d.subtitle, 'defaultContent.subtitle', LIMITS.subtitle, { optional: true }),
    chapters: chapters(d.chapters, 'defaultContent.chapters'),
  }
  if (t.tags !== undefined && (!Array.isArray(t.tags) || t.tags.length > 50 || t.tags.some((x) => typeof x !== 'string' || x.length > 100))) {
    bad('Invalid tags')
  }
  if (t.latex !== undefined) str(t.latex, 'latex', MAX_LATEX_LENGTH)
  if (t.source !== undefined && !['builder', 'latex', 'ai'].includes(t.source as string)) bad('Invalid source')
  // isAllowedSource() in firestore.rules
  if ((t.source ?? 'builder') === 'ai' && !isPremium) bad('Premium account required for this template source', 403)
  const out: Json = {}
  for (const k of TEMPLATE_DATA_FIELDS) if (t[k] !== undefined) out[k] = t[k]
  out.defaultContent = content
  if (t.elementPositions !== undefined) out.elementPositions = positions(t.elementPositions, 'elementPositions')
  return out
}

function validateProject(p: Json): Json {
  const out: Json = {}
  if (p.title !== undefined) out.title = str(p.title, 'title', LIMITS.title)
  if (p.author !== undefined) out.author = str(p.author, 'author', LIMITS.author)
  if (p.subtitle !== undefined) out.subtitle = str(p.subtitle, 'subtitle', LIMITS.subtitle)
  if (p.chapters !== undefined) out.chapters = chapters(p.chapters, 'chapters')
  if (p.status !== undefined) {
    if (p.status !== 'draft' && p.status !== 'published') bad('Invalid status')
    out.status = p.status
  }
  if (p.templateSource !== undefined) {
    if (p.templateSource !== 'builtin' && p.templateSource !== 'user') bad('Invalid templateSource')
    out.templateSource = p.templateSource
  }
  if (p.customizations !== undefined) {
    // Only a style snapshot is stored here (lib/template-source.ts)
    if (!isObject(p.customizations) || Object.keys(p.customizations).some((k) => k !== 'style')) bad('Invalid customizations')
    const custom: Json = {}
    if (p.customizations.style !== undefined) {
      const style = parseStyle(p.customizations.style)
      if ('error' in style) bad(`customizations.style: ${style.error}`)
      custom.style = style
    }
    out.customizations = custom
  }
  if (p.elementPositions !== undefined) out.elementPositions = positions(p.elementPositions, 'elementPositions')
  return out
}

// ===== Response mappers =====
function toProfile(u: UserRecord) {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoURL: u.photoUrl ?? '',
    accountType: u.accountType,
    tier: u.tier,
    totalEarnings: u.totalEarnings,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    onboardingCompleted: u.onboardingCompleted,
    ...(u.bio != null ? { bio: u.bio } : {}),
    ...(u.premiumInterest != null ? { premiumInterest: u.premiumInterest } : {}),
  }
}

function toAuthUser(u: UserRecord) {
  return { uid: u.uid, email: u.email, displayName: u.displayName, photoURL: u.photoUrl || null, emailVerified: false }
}

function toTemplate(t: TemplateRecord) {
  return {
    ...t.data,
    id: t.id,
    creatorId: t.creatorId,
    isPublished: t.isPublished,
    usageCount: t.usageCount,
    revenuePercentage: t.revenuePercentage,
    version: t.version,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  }
}

function toProject(p: ProjectRecord) {
  return { ...p.data, id: p.id, userId: p.userId, templateId: p.templateId, createdAt: p.createdAt, updatedAt: p.updatedAt }
}

function toSuggestion(s: SuggestionRecord) {
  return {
    id: s.id,
    templateId: s.templateId,
    suggestedBy: s.suggestedBy,
    suggestedByName: s.suggestedByName ?? undefined,
    creatorId: s.creatorId,
    title: s.title,
    description: s.description,
    changes: s.changes,
    ...(s.patch ? { patch: s.patch } : {}),
    status: s.status,
    createdAt: s.createdAt,
    ...(s.resolvedAt != null ? { resolvedAt: s.resolvedAt } : {}),
  }
}

// ===== Helpers =====
function need(ctx: Ctx): SessionUser {
  if (!ctx.user) throw new HttpError(401, 'Sign in required', 'unauthenticated')
  return ctx.user
}

/** Reads a JSON object body without buffering more than `limit` bytes. */
async function readJson(request: Request, limit: number): Promise<Json> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(declared) && declared > limit) throw new HttpError(413, 'Request body too large')
  let text = ''
  if (request.body) {
    const reader = request.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel().catch(() => undefined)
        throw new HttpError(413, 'Request body too large')
      }
      chunks.push(value)
    }
    text = Buffer.concat(chunks).toString('utf8')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text || '{}')
  } catch {
    throw new HttpError(400, 'Invalid JSON')
  }
  if (!isObject(parsed)) throw new HttpError(400, 'Body must be a JSON object')
  return parsed
}

async function findSession(store: Store, request: Request): Promise<{ user: SessionUser; tokenHash: string } | null> {
  const token = parseCookies(request.headers.get('cookie'))[SESSION_COOKIE]
  if (!token || token.length > 200) return null
  const tokenHash = sha256(token)
  const session = await store.findSession(tokenHash)
  if (!session) return null
  if (session.expiresAt <= Date.now()) {
    await store.deleteSession(tokenHash)
    return null
  }
  return { tokenHash, user: session.user }
}

/** Rotates the session: drops the one in the request cookie, issues a new token and CSRF token. */
async function startSession(ctx: Ctx, userId: string) {
  const now = Date.now()
  await ctx.store.deleteExpiredSessions(now)
  const old = parseCookies(ctx.request.headers.get('cookie'))[SESSION_COOKIE]
  if (old) await ctx.store.deleteSession(sha256(old))
  const token = newToken()
  await ctx.store.insertSession(sha256(token), userId, now, now + SESSION_TTL_MS)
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

/** Template visible to this user (published, or own). Otherwise behaves as missing. */
async function visibleTemplate(db: StoreOps, user: SessionUser, id: string, lock = false): Promise<TemplateRecord> {
  const t = await db.getTemplate(id, { lock })
  if (!t || (!t.isPublished && t.creatorId !== user.uid)) bad('Template not found', 404)
  return t
}

/** Template the user owns. Published templates of others answer 403, hidden ones 404. */
async function ownTemplate(db: StoreOps, user: SessionUser, id: string, lock = false): Promise<TemplateRecord> {
  const t = await visibleTemplate(db, user, id, lock)
  if (t.creatorId !== user.uid) bad('Only the creator can do this', 403)
  return t
}

/** Merge a creator's patch into a template, validate the result like the rules do. */
async function applyTemplateUpdate(ctx: Ctx, user: SessionUser, id: string, body: Json, forced: Json = {}) {
  return ctx.store.transaction(async (db) => {
    const t = await ownTemplate(db, user, id, true)
    const current = toTemplate(t) as Json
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
    merged.creatorName = user.displayName || 'Anonymous'
    if (typeof merged.isPublished !== 'boolean') bad('isPublished must be a boolean')
    if (!isAllowedRevenueShare(merged.revenuePercentage, t.revenuePercentage)) {
      bad(`The revenue share is fixed at ${DEFAULT_REVENUE_SHARE}%`, 403)
    }
    const data = validateTemplate(merged, user.accountType === 'premium')
    await db.updateTemplate(id, {
      isPublished: merged.isPublished as boolean,
      revenuePercentage: merged.revenuePercentage as number,
      version: t.version,
      updatedAt: Date.now(),
      data,
    })
  })
}

// ===== Route table =====
const routes: Array<{ method: string; pattern: string[]; handler: Handler }> = []
function route(method: string, pattern: string, handler: Handler) {
  routes.push({ method, pattern: pattern.split('/'), handler })
}

// ----- Health / CSRF -----
route('GET', 'health', async (ctx) => {
  await ctx.store.ping()
  return { ok: true, backend: 'custom' }
})

route('GET', 'csrf', (ctx) => ({ csrfToken: ensureCsrf(ctx) }))

function ensureCsrf(ctx: Ctx): string {
  let token = parseCookies(ctx.request.headers.get('cookie'))[CSRF_COOKIE]
  if (!token || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) {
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
  else limitOrThrow('signup-shared', SIGNUP_SHARED_LIMIT)
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) authError(400, 'auth/invalid-email', 'Invalid email')
  const password = body.password
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    authError(400, 'auth/weak-password', 'Password must be 6 to 128 characters')
  }
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
  if (displayName.length < 1 || displayName.length > 100) bad('Name must be 1 to 100 characters')

  const now = Date.now()
  const user: UserRecord = {
    uid: newId(),
    email,
    displayName,
    photoUrl: '',
    bio: null,
    premiumInterest: null,
    onboardingCompleted: false,
    accountType: 'free',
    tier: 'standard',
    totalEarnings: 0,
    passwordHash: await hashPassword(password),
    createdAt: now,
    updatedAt: now,
  }
  if ((await ctx.store.insertUser(user)) === 'duplicate-email') {
    authError(409, 'auth/email-already-in-use', 'An account with this email already exists.')
  }
  await startSession(ctx, user.uid)
  return { user: toAuthUser(user), profile: toProfile(user) }
})

route('POST', 'auth/login', async (ctx) => {
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const ip = clientIp(ctx.request)
  limitOrThrow(`login:${ip}:${email}`, LOGIN_LIMIT)
  if (ip !== 'direct') limitOrThrow(`login-ip:${ip}`, { ...LOGIN_LIMIT, count: LOGIN_LIMIT.count * IP_FACTOR })
  if (!email || !password || password.length > 128) {
    authError(400, 'auth/invalid-credential', 'Invalid email or password.')
  }
  const user = await ctx.store.getUserByEmail(email)
  if (!user) {
    await verifyAgainstDummy(password)
    authError(401, 'auth/invalid-credential', 'Invalid email or password.')
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    authError(401, 'auth/invalid-credential', 'Invalid email or password.')
  }
  const now = Date.now()
  // Hashes made with older (weaker) scrypt parameters are upgraded on the next login
  const update: Parameters<StoreOps['updateUser']>[1] = { updatedAt: now }
  if (needsRehash(user.passwordHash)) update.passwordHash = await hashPassword(password)
  await ctx.store.updateUser(user.uid, update)
  await startSession(ctx, user.uid)
  return { user: toAuthUser(user), profile: toProfile({ ...user, updatedAt: now }) }
})

route('POST', 'auth/logout', async (ctx) => {
  const token = parseCookies(ctx.request.headers.get('cookie'))[SESSION_COOKIE]
  if (token) await ctx.store.deleteSession(sha256(token))
  ctx.cookies.push(clearSessionCookie(), csrfCookie(newToken()))
  return { ok: true }
})

route('GET', 'auth/me', async (ctx) => {
  ensureCsrf(ctx)
  if (!ctx.user) return { user: null, profile: null }
  const user = await ctx.store.getUser(ctx.user.uid)
  if (!user) return { user: null, profile: null }
  return { user: toAuthUser(user), profile: toProfile(user) }
})

route('POST', 'auth/password-reset-request', async (ctx) => {
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  const ip = clientIp(ctx.request)
  limitOrThrow(`reset:${ip}:${email}`, RESET_LIMIT)
  if (ip !== 'direct') limitOrThrow(`reset-ip:${ip}`, { ...RESET_LIMIT, count: RESET_LIMIT.count * IP_FACTOR })
  // Reset is not implemented: no token is stored and no email is sent, so nothing accumulates.
  // Same answer whether or not the account exists
  return { ok: true }
})

// ----- Users -----
route('GET', 'users/:uid', async (ctx) => {
  const user = need(ctx)
  if (ctx.params.uid !== user.uid) bad('Profile not found', 404)
  const row = await ctx.store.getUser(user.uid)
  if (!row) bad('Profile not found', 404)
  return toProfile(row)
})

route('PATCH', 'users/:uid', async (ctx) => {
  const user = need(ctx)
  if (ctx.params.uid !== user.uid) bad('You can only edit your own profile', 403)
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  const update: Parameters<StoreOps['updateUser']>[1] = {}
  for (const [key, value] of Object.entries(body)) {
    if (key === 'updatedAt') continue
    if (!(EDITABLE_USER_FIELDS as readonly string[]).includes(key)) bad(`Field not editable: ${key}`, 403)
    switch (key) {
      case 'displayName':
        update.displayName = str(value, key, 100, { min: 1 }).trim()
        break
      case 'photoURL': {
        const v = str(value, key, 2048)
        if (v && !/^https:\/\/[^\s"'<>]+$/i.test(v)) bad('photoURL must be an https URL')
        update.photoUrl = v
        break
      }
      case 'bio':
        update.bio = str(value, key, 1000)
        break
      case 'premiumInterest':
      case 'onboardingCompleted':
        if (typeof value !== 'boolean') bad(`${key} must be a boolean`)
        update[key] = value
        break
    }
  }
  update.updatedAt = Date.now()
  await ctx.store.updateUser(user.uid, update)
  return { ok: true }
})

// ----- Templates -----
route('GET', 'templates', async (ctx) => {
  const user = need(ctx)
  if (ctx.query.get('mine')) {
    return { templates: (await ctx.store.listTemplatesByCreator(user.uid)).map(toTemplate) }
  }
  const limit = Math.min(Math.max(Math.trunc(Number(ctx.query.get('limit'))) || 50, 1), 200)
  return { templates: (await ctx.store.listPublishedTemplates(limit)).map(toTemplate) }
})

route('GET', 'templates/:id', async (ctx) => toTemplate(await visibleTemplate(ctx.store, need(ctx), ctx.params.id)))

route('POST', 'templates', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, BOOK_BODY_LIMIT)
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
  const share = body.revenuePercentage ?? DEFAULT_REVENUE_SHARE
  if (share !== DEFAULT_REVENUE_SHARE) bad(`The revenue share is fixed at ${DEFAULT_REVENUE_SHARE}%`, 403)
  const data = validateTemplate({ ...body, creatorName: user.displayName || 'Anonymous' }, user.accountType === 'premium')
  if ((await ctx.store.listTemplatesByCreator(user.uid)).length >= MAX_TEMPLATES_PER_USER) {
    bad(`You can have at most ${MAX_TEMPLATES_PER_USER} templates`, 403)
  }
  const id = newId()
  const now = Date.now()
  await ctx.store.insertTemplate({
    id, creatorId: user.uid, isPublished: false, usageCount: 0, revenuePercentage: DEFAULT_REVENUE_SHARE,
    version: 1, createdAt: now, updatedAt: now, data,
  })
  return { id }
})

route('PATCH', 'templates/:id', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, BOOK_BODY_LIMIT)
  await applyTemplateUpdate(ctx, user, ctx.params.id, body)
  return { ok: true }
})

route('POST', 'templates/:id/publish', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  await applyTemplateUpdate(ctx, user, ctx.params.id, {}, {
    isPublished: true,
    revenuePercentage: body.revenuePercentage ?? DEFAULT_REVENUE_SHARE,
  })
  return { ok: true }
})

route('POST', 'templates/:id/unpublish', async (ctx) => {
  await applyTemplateUpdate(ctx, need(ctx), ctx.params.id, {}, { isPublished: false })
  return { ok: true }
})

route('DELETE', 'templates/:id', async (ctx) => {
  const user = need(ctx)
  await ctx.store.transaction(async (db) => {
    const t = await ownTemplate(db, user, ctx.params.id, true)
    if (t.isPublished) bad('Unpublish the template before deleting it', 403)
    await db.deleteTemplate(ctx.params.id)
  })
  return { ok: true }
})

route('GET', 'templates/:id/usage', async (ctx) => {
  const user = need(ctx)
  await visibleTemplate(ctx.store, user, ctx.params.id)
  const usage = await ctx.store.listUsage(ctx.params.id, user.uid)
  return {
    usage: usage.map((u) => ({ id: u.id, templateId: u.templateId, userId: u.userId, creatorId: u.creatorId, ebookTitle: u.ebookTitle, usedAt: u.usedAt })),
  }
})

// ----- Projects -----
async function ownProject(db: StoreOps, user: SessionUser, id: string): Promise<ProjectRecord> {
  const p = await db.getProject(id)
  if (!p || p.userId !== user.uid) bad('Project not found', 404)
  return p
}

function checkProjectKeys(body: Json, user: SessionUser, verb: string) {
  for (const key of Object.keys(body)) {
    if (key === 'userId') {
      if (body.userId !== user.uid) bad(`userId ${verb}`, 403)
    } else if (!PROJECT_FIELDS.has(key) && !PROJECT_IGNORED_FIELDS.has(key)) bad(`Unknown field: ${key}`)
  }
}

route('GET', 'projects', async (ctx) => ({ projects: (await ctx.store.listProjects(need(ctx).uid)).map(toProject) }))

route('GET', 'projects/:id', async (ctx) => toProject(await ownProject(ctx.store, need(ctx), ctx.params.id)))

route('POST', 'projects', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, BOOK_BODY_LIMIT)
  checkProjectKeys(body, user, 'must be the signed-in user')
  const templateId = str(body.templateId, 'templateId', 100, { min: 1 })
  if (!TEMPLATE_ID_RE.test(templateId)) bad('Invalid templateId')
  const data = validateProject(body)
  if ((await ctx.store.countProjects(user.uid)) >= MAX_PROJECTS_PER_USER) {
    bad(`You can have at most ${MAX_PROJECTS_PER_USER} projects`, 403)
  }
  const id = newId()
  const now = Date.now()

  await ctx.store.transaction(async (db) => {
    await db.insertProject({ id, userId: user.uid, templateId, createdAt: now, updatedAt: now, data })
    // Usage is counted here and only here: the first time this user starts a project from
    // a published template owned by someone else. Duplicates and later projects do not count.
    const tpl = await db.getTemplate(templateId, { lock: true })
    if (tpl && tpl.isPublished && tpl.creatorId !== user.uid) {
      const first = await db.insertUsageIfFirst({
        id: `${user.uid}_${id}`, templateId, userId: user.uid, creatorId: tpl.creatorId, projectId: id,
        ebookTitle: String(data.title ?? '').slice(0, LIMITS.title), usedAt: now,
      })
      if (first) await db.incrementTemplateUsage(templateId)
    }
  })
  return { id }
})

route('PATCH', 'projects/:id', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, BOOK_BODY_LIMIT)
  checkProjectKeys(body, user, 'cannot be changed')
  const patch = validateProject(body)
  let templateId: string | undefined
  if (body.templateId !== undefined) {
    templateId = str(body.templateId, 'templateId', 100, { min: 1 })
    if (!TEMPLATE_ID_RE.test(templateId)) bad('Invalid templateId')
  }
  await ctx.store.transaction(async (db) => {
    const p = await ownProject(db, user, ctx.params.id)
    await db.updateProject(ctx.params.id, { templateId: templateId ?? p.templateId, updatedAt: Date.now(), data: { ...p.data, ...patch } })
  })
  return { ok: true }
})

route('DELETE', 'projects/:id', async (ctx) => {
  await ownProject(ctx.store, need(ctx), ctx.params.id)
  // Usage logs are kept so creator statistics stay accurate
  await ctx.store.deleteProject(ctx.params.id)
  return { ok: true }
})

// ----- Drafts -----
route('GET', 'drafts/me', async (ctx) => ({ ebook: await ctx.store.getDraft(need(ctx).uid) }))

route('PUT', 'drafts/me', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, BOOK_BODY_LIMIT)
  if (!isObject(body.ebook)) bad('ebook is required')
  const e = body.ebook
  const ebook: Json = {
    title: str(e.title ?? '', 'ebook.title', LIMITS.title),
    author: str(e.author ?? '', 'ebook.author', LIMITS.author),
    subtitle: str(e.subtitle ?? '', 'ebook.subtitle', LIMITS.subtitle),
    chapters: chapters(e.chapters, 'ebook.chapters'),
  }
  if (e.templateId !== undefined) {
    const templateId = str(e.templateId, 'ebook.templateId', 100)
    if (templateId && !TEMPLATE_ID_RE.test(templateId)) bad('Invalid templateId')
    ebook.templateId = templateId
  }
  await ctx.store.upsertDraft(user.uid, ebook, Date.now())
  return { ok: true }
})

route('DELETE', 'drafts/me', async (ctx) => {
  await ctx.store.deleteDraft(need(ctx).uid)
  return { ok: true }
})

// ----- Suggestions -----
route('GET', 'suggestions/pending-counts', async (ctx) => ({ counts: await ctx.store.pendingSuggestionCounts(need(ctx).uid) }))

route('GET', 'templates/:id/suggestions', async (ctx) => {
  const user = need(ctx)
  const by = ctx.query.get('as') === 'creator' ? 'creator' : 'suggester'
  return { suggestions: (await ctx.store.listSuggestions(ctx.params.id, by, user.uid)).map(toSuggestion) }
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
  const tpl = await ctx.store.getTemplate(ctx.params.id)
  if (!tpl || !tpl.isPublished) bad('Template not found', 404)
  if (tpl.creatorId === user.uid) bad('You cannot suggest changes to your own template', 403)
  if ((await ctx.store.countPendingSuggestionsBy(tpl.id, user.uid)) >= MAX_PENDING_SUGGESTIONS_PER_TEMPLATE) {
    bad(`You already have ${MAX_PENDING_SUGGESTIONS_PER_TEMPLATE} pending suggestions for this template`, 429)
  }
  const patch = sanitizePatch(body.patch)
  const id = newId()
  await ctx.store.insertSuggestion({
    id, templateId: tpl.id, suggestedBy: user.uid, suggestedByName: user.displayName || 'Anonymous', creatorId: tpl.creatorId,
    title: input.title, description: input.description, changes: input.changes,
    patch: isEmptyPatch(patch) ? null : (patch as Json), status: 'pending', createdAt: Date.now(), resolvedAt: null,
  })
  return { id }
})

route('POST', 'templates/:id/suggestions/:sid/resolve', async (ctx) => {
  const user = need(ctx)
  const body = await readJson(ctx.request, AUTH_BODY_LIMIT)
  if (typeof body.approve !== 'boolean') bad('approve must be a boolean')
  const approve = body.approve
  await ctx.store.transaction(async (db) => {
    const sug = await db.getSuggestion(ctx.params.sid, ctx.params.id, { lock: true })
    if (!sug || (sug.creatorId !== user.uid && sug.suggestedBy !== user.uid)) bad('Suggestion not found', 404)
    if (sug.creatorId !== user.uid) bad('Only the template creator can resolve suggestions', 403)
    if (sug.status !== 'pending') bad('Suggestion was already resolved', 409)
    const now = Date.now()
    if (approve && sug.patch) {
      const patch = sanitizePatch(sug.patch)
      if (!isEmptyPatch(patch)) {
        const tpl = await db.getTemplate(ctx.params.id, { lock: true })
        if (!tpl) bad('Template not found', 404)
        const merged: Json = { ...tpl.data }
        const { fonts, ...rest } = patch
        Object.assign(merged, rest)
        if (fonts) {
          const cur = merged.fonts as { heading: string; body: string }
          merged.fonts = { heading: fonts.heading ?? cur.heading, body: fonts.body ?? cur.body }
        }
        await db.updateTemplate(ctx.params.id, {
          isPublished: tpl.isPublished, revenuePercentage: tpl.revenuePercentage, version: tpl.version + 1, updatedAt: now, data: merged,
        })
      }
    }
    await db.setSuggestionStatus(sug.id, approve ? 'approved' : 'rejected', now)
  })
  return { ok: true }
})

route('DELETE', 'templates/:id/suggestions/:sid', async (ctx) => {
  const user = need(ctx)
  await ctx.store.transaction(async (db) => {
    const sug = await db.getSuggestion(ctx.params.sid, ctx.params.id, { lock: true })
    if (!sug || (sug.creatorId !== user.uid && sug.suggestedBy !== user.uid)) bad('Suggestion not found', 404)
    if (sug.suggestedBy !== user.uid) bad('Only the suggester can withdraw a suggestion', 403)
    if (sug.status !== 'pending') bad('Only pending suggestions can be withdrawn', 403)
    await db.deleteSuggestion(sug.id)
  })
  return { ok: true }
})

/** Method and path pattern of every route (used by the security tests). */
export function routeList(): Array<{ method: string; path: string }> {
  return routes.map((r) => ({ method: r.method, path: r.pattern.join('/') }))
}

// ===== Dispatcher =====
function safeDecode(value: string): string {
  let decoded: string
  try {
    decoded = decodeURIComponent(value)
  } catch {
    throw new HttpError(400, 'Malformed path encoding', 'bad-request')
  }
  if (decoded.length > 200 || /[\u0000-\u001f/\\]/.test(decoded)) throw new HttpError(400, 'Invalid id', 'bad-request')
  return decoded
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
      const type = request.headers.get('content-type')
      if (type && !/^application\/json\b/i.test(type)) throw new HttpError(415, 'Content-Type must be application/json')
    }

    const store = getStore()
    const session = await findSession(store, request)
    const ctx: Ctx = { request, params: found.params as Record<string, string>, query: url.searchParams, user: session?.user ?? null, cookies, store }
    if (MUTATING_METHODS.has(method) && ctx.user) limitOrThrow(`write:${ctx.user.uid}`, WRITE_LIMIT)

    const result = await found.r.handler(ctx)
    return respond(result, 200, cookies)
  } catch (error) {
    if (error instanceof HttpError) {
      return respond({ error: { code: error.code ?? `http-${error.status}`, message: error.message } }, error.status, cookies, error.headers)
    }
    // Never echo internal error text (SQL, file paths) to the client
    console.error('[custom-backend] unhandled error:', error instanceof Error ? error.message : 'unknown')
    return respond({ error: { code: 'internal', message: 'Internal server error' } }, 500, [])
  }
}
