// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ebook-backend-'))
process.env.CUSTOM_DB_PATH = path.join(dir, 'test.db')
process.env.NEXT_PUBLIC_BACKEND = 'custom'

import { getBackend, parseBackend } from '@/lib/backend/provider'
import { handleBackendRequest } from '@/lib/server/api'
import { closeDb, getDb } from '@/lib/server/db'
import { resetRateLimits } from '@/lib/server/rate-limit'
import { hashPassword, verifyPassword, sha256 } from '@/lib/server/security'

const ORIGIN = 'http://localhost:3000'

class Client {
  cookies: Record<string, string> = {}
  lastSetCookie: string[] = []

  async call(method: string, p: string, body?: unknown, opts: { csrf?: boolean; origin?: string | null } = {}) {
    const headers: Record<string, string> = {}
    if (body !== undefined) headers['content-type'] = 'application/json'
    const jar = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ')
    if (jar) headers.cookie = jar
    if (method !== 'GET') {
      if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN
      if (opts.csrf !== false && this.cookies.ebook_csrf) headers['x-csrf-token'] = this.cookies.ebook_csrf
    }
    const res = await handleBackendRequest(
      new Request(`${ORIGIN}/api/backend/${p}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    )
    this.lastSetCookie = res.headers.getSetCookie()
    for (const c of this.lastSetCookie) {
      const [pair, ...attrs] = c.split(';')
      const i = pair.indexOf('=')
      const name = pair.slice(0, i)
      const value = pair.slice(i + 1)
      if (attrs.some((a) => a.trim() === 'Max-Age=0')) delete this.cookies[name]
      else this.cookies[name] = value
    }
    const json = await res.json().catch(() => null)
    return { status: res.status, json, headers: res.headers }
  }

  async init() {
    await this.call('GET', 'csrf')
    return this
  }

  async signup(email: string, name = 'Test User', password = 'password123') {
    return this.call('POST', 'auth/signup', { email, password, displayName: name })
  }
}

async function newUser(email: string, name?: string) {
  const c = await new Client().init()
  const res = await c.signup(email, name)
  expect(res.status).toBe(200)
  return { c, uid: res.json.user.uid as string }
}

const tplBody = (over: Record<string, unknown> = {}) => ({
  name: 'My Template',
  description: 'desc',
  category: 'Business',
  coverStyle: 'modern',
  fonts: { heading: 'Georgia', body: 'Inter' },
  accentColor: '#112233',
  accentBg: 'from-slate-900 to-slate-950',
  defaultContent: { title: 't', author: 'a', subtitle: 's', chapters: [{ id: '1', title: 'c', content: 'x' }] },
  isPublished: false,
  usageCount: 0,
  revenuePercentage: 30,
  tags: ['Business'],
  ...over,
})

const projBody = (over: Record<string, unknown> = {}) => ({
  templateSource: 'user', title: 'Book', author: 'A', subtitle: '', chapters: [], status: 'draft', ...over,
})

beforeEach(() => {
  resetRateLimits()
  const db = getDb()
  for (const t of ['suggestions', 'template_usage', 'user_drafts', 'user_projects', 'templates', 'password_resets', 'sessions', 'users']) {
    db.exec(`DELETE FROM ${t}`)
  }
})

afterAll(() => {
  closeDb()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('passwords', () => {
  it('hashes with a random salt and verifies', async () => {
    const a = await hashPassword('secret-pass')
    const b = await hashPassword('secret-pass')
    expect(a).not.toBe(b)
    expect(a).not.toContain('secret-pass')
    expect(a.startsWith('scrypt$32768$8$3$')).toBe(true)
    expect(await verifyPassword('secret-pass', a)).toBe(true)
    expect(await verifyPassword('wrong', a)).toBe(false)
    expect(await verifyPassword('x', 'garbage')).toBe(false)
  })

  it('never stores the plain password', async () => {
    await newUser('plain@example.com')
    const row = getDb().prepare('SELECT password_hash FROM users WHERE email = ?').get('plain@example.com') as { password_hash: string }
    expect(row.password_hash).not.toContain('password123')
    expect(row.password_hash.startsWith('scrypt$')).toBe(true)
  })
})

describe('sessions and cookies', () => {
  it('sets an httpOnly SameSite=Lax session cookie and stores only the hash', async () => {
    const c = await new Client().init()
    await c.signup('a@example.com')
    const session = c.lastSetCookie.find((x) => x.startsWith('ebook_session='))!
    expect(session).toContain('HttpOnly')
    expect(session).toContain('SameSite=Lax')
    const token = c.cookies.ebook_session
    const rows = getDb().prepare('SELECT token_hash FROM sessions').all() as Array<{ token_hash: string }>
    expect(rows.map((r) => r.token_hash)).toEqual([sha256(token)])
    const csrf = c.lastSetCookie.find((x) => x.startsWith('ebook_csrf='))!
    expect(csrf).not.toContain('HttpOnly')
  })

  it('marks the cookie Secure when configured', async () => {
    process.env.CUSTOM_COOKIE_SECURE = 'true'
    try {
      const c = await new Client().init()
      await c.signup('sec@example.com')
      expect(c.lastSetCookie.find((x) => x.startsWith('ebook_session='))).toContain('Secure')
    } finally {
      delete process.env.CUSTOM_COOKIE_SECURE
    }
  })

  it('rejects an expired session', async () => {
    const { c } = await newUser('exp@example.com')
    expect((await c.call('GET', 'auth/me')).json.user).not.toBeNull()
    getDb().exec('UPDATE sessions SET expires_at = 1')
    expect((await c.call('GET', 'auth/me')).json.user).toBeNull()
    expect((await c.call('GET', 'projects')).status).toBe(401)
  })

  it('issues a new session on login and invalidates it on logout', async () => {
    const { c } = await newUser('login@example.com')
    const first = c.cookies.ebook_session
    await c.call('POST', 'auth/logout', {})
    expect((await c.call('GET', 'auth/me')).json.user).toBeNull()
    const res = await c.call('POST', 'auth/login', { email: 'login@example.com', password: 'password123' })
    expect(res.status).toBe(200)
    expect(c.cookies.ebook_session).not.toBe(first)
    expect((await c.call('GET', 'auth/me')).json.user.email).toBe('login@example.com')
  })

  it('answers wrong password and unknown email identically', async () => {
    await newUser('who@example.com')
    const c = await new Client().init()
    const a = await c.call('POST', 'auth/login', { email: 'who@example.com', password: 'nope-nope' })
    const b = await c.call('POST', 'auth/login', { email: 'nobody@example.com', password: 'nope-nope' })
    expect(a.status).toBe(401)
    expect(b.status).toBe(401)
    expect(a.json).toEqual(b.json)
  })
})

describe('CSRF, Origin and limits', () => {
  it('rejects a mutating request without the CSRF header', async () => {
    const c = await new Client().init()
    const res = await c.call('POST', 'auth/signup', { email: 'c@example.com', password: 'password123', displayName: 'C' }, { csrf: false })
    expect(res.status).toBe(403)
    expect(res.json.error.code).toBe('csrf')
  })

  it('rejects a CSRF header that does not match the cookie', async () => {
    const c = await new Client().init()
    c.cookies.ebook_csrf = 'cookie-value'
    const headers = { 'content-type': 'application/json', origin: ORIGIN, cookie: 'ebook_csrf=cookie-value', 'x-csrf-token': 'other' }
    const res = await handleBackendRequest(new Request(`${ORIGIN}/api/backend/auth/logout`, { method: 'POST', headers, body: '{}' }))
    expect(res.status).toBe(403)
  })

  it('rejects a foreign or missing Origin', async () => {
    const c = await new Client().init()
    const body = { email: 'o@example.com', password: 'password123', displayName: 'O' }
    const evil = await c.call('POST', 'auth/signup', body, { origin: 'https://evil.example' })
    expect(evil.status).toBe(403)
    expect(evil.json.error.code).toBe('bad-origin')
    const none = await c.call('POST', 'auth/signup', body, { origin: null })
    expect(none.status).toBe(403)
    expect(getDb().prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 })
  })

  it('does not require CSRF for GET', async () => {
    const res = await new Client().call('GET', 'health')
    expect(res.status).toBe(200)
    expect(res.json.ok).toBe(true)
  })

  it('rate limits login with 429 and Retry-After', async () => {
    const { c } = await newUser('rl@example.com')
    await c.call('POST', 'auth/logout', {})
    let last = { status: 0, headers: new Headers() }
    for (let i = 0; i < 11; i++) {
      last = await c.call('POST', 'auth/login', { email: 'rl@example.com', password: 'wrong-pass' })
    }
    expect(last.status).toBe(429)
    expect(last.headers.get('retry-after')).toBeTruthy()
    // even the right password is blocked while limited
    expect((await c.call('POST', 'auth/login', { email: 'rl@example.com', password: 'password123' })).status).toBe(429)
  })

  it('rate limits signup and reset requests', async () => {
    const c = await new Client().init()
    let status = 0
    for (let i = 0; i < 6; i++) status = (await c.call('POST', 'auth/signup', { email: 'dup@example.com', password: 'x', displayName: 'D' })).status
    expect(status).toBe(429)
    for (let i = 0; i < 6; i++) status = (await c.call('POST', 'auth/password-reset-request', { email: 'dup@example.com' })).status
    expect(status).toBe(429)
  })

  it('rejects oversized bodies', async () => {
    const c = await new Client().init()
    const res = await c.call('POST', 'auth/signup', { email: 'big@example.com', password: 'password123', displayName: 'x'.repeat(20000) })
    expect(res.status).toBe(413)
  })

  it('answers the same for unknown emails and stores no reset token', async () => {
    await newUser('reset@example.com')
    const c = await new Client().init()
    const known = await c.call('POST', 'auth/password-reset-request', { email: 'reset@example.com' })
    const unknown = await c.call('POST', 'auth/password-reset-request', { email: 'ghost@example.com' })
    expect(known.json).toEqual(unknown.json)
    const row = getDb().prepare('SELECT COUNT(*) AS n FROM password_resets').get() as { n: number }
    expect(row.n).toBe(0)
  })

  it('does not share one rate-limit bucket between different users without a trusted proxy', { timeout: 30_000 }, async () => {
    const c = await new Client().init()
    // 60 failed logins for different emails would exhaust a shared per-address bucket (50)
    for (let i = 0; i < 60; i++) await c.call('POST', 'auth/login', { email: `u${i}@example.com`, password: 'wrong-pass' })
    const { c: other } = await newUser('innocent@example.com')
    await other.call('POST', 'auth/logout', {})
    const res = await other.call('POST', 'auth/login', { email: 'innocent@example.com', password: 'password123' })
    expect(res.status).toBe(200)
  })

  it('ignores a malformed cookie and rejects a malformed path with 400 instead of 500', async () => {
    const bad = await handleBackendRequest(
      new Request(`${ORIGIN}/api/backend/health`, { headers: { cookie: 'a=%E0%A4%A; b=ok' } })
    )
    expect(bad.status).toBe(200)
    const path = await handleBackendRequest(new Request(`${ORIGIN}/api/backend/templates/%E0%A4%A`))
    expect(path.status).toBe(400)
  })
})

describe('authorization: users', () => {
  it('owner reads own profile only; anonymous and others are denied', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    const anon = await new Client().init()
    expect((await a.c.call('GET', `users/${a.uid}`)).json.email).toBe('a@example.com')
    expect((await b.c.call('GET', `users/${a.uid}`)).status).toBe(404)
    expect((await anon.call('GET', `users/${a.uid}`)).status).toBe(401)
  })

  it('new users start free/standard with no earnings and cannot change those', async () => {
    const a = await newUser('a@example.com')
    const me = (await a.c.call('GET', `users/${a.uid}`)).json
    expect(me).toMatchObject({ accountType: 'free', tier: 'standard', totalEarnings: 0, onboardingCompleted: false })
    for (const field of [{ accountType: 'premium' }, { tier: 'creator' }, { totalEarnings: 1e6 }, { email: 'x@y.zz' }, { uid: 'abc' }]) {
      expect((await a.c.call('PATCH', `users/${a.uid}`, field)).status).toBe(403)
    }
    expect((await a.c.call('PATCH', `users/${a.uid}`, { bio: 'hi', onboardingCompleted: true, premiumInterest: true })).status).toBe(200)
    const after = (await a.c.call('GET', `users/${a.uid}`)).json
    expect(after).toMatchObject({ bio: 'hi', onboardingCompleted: true, premiumInterest: true, accountType: 'free' })
  })

  it('cannot edit another user profile', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    expect((await b.c.call('PATCH', `users/${a.uid}`, { bio: 'pwned' })).status).toBe(403)
  })

  it('rejects javascript: photo URLs', async () => {
    const a = await newUser('a@example.com')
    expect((await a.c.call('PATCH', `users/${a.uid}`, { photoURL: 'javascript:alert(1)' })).status).toBe(400)
  })
})

describe('authorization: templates', () => {
  it('requires sign in', async () => {
    const anon = await new Client().init()
    expect((await anon.call('GET', 'templates')).status).toBe(401)
    expect((await anon.call('POST', 'templates', tplBody())).status).toBe(401)
  })

  it('creates unpublished templates owned by the caller', async () => {
    const a = await newUser('a@example.com')
    const { json } = await a.c.call('POST', 'templates', tplBody())
    const t = (await a.c.call('GET', `templates/${json.id}`)).json
    expect(t).toMatchObject({ creatorId: a.uid, isPublished: false, usageCount: 0, version: 1 })
  })

  it('rejects forged ownership, publish-on-create, usage and bad revenue', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    expect((await a.c.call('POST', 'templates', tplBody({ creatorId: b.uid }))).status).toBe(403)
    expect((await a.c.call('POST', 'templates', tplBody({ isPublished: true }))).status).toBe(403)
    expect((await a.c.call('POST', 'templates', tplBody({ usageCount: 50 }))).status).toBe(403)
    // The revenue share is a fixed 30% perk: any other value is mass assignment
    expect((await a.c.call('POST', 'templates', tplBody({ revenuePercentage: 71 }))).status).toBe(403)
    expect((await a.c.call('POST', 'templates', tplBody({ revenuePercentage: -1 }))).status).toBe(403)
    expect((await a.c.call('POST', 'templates', tplBody({ revenuePercentage: 70 }))).status).toBe(403)
    expect((await a.c.call('POST', 'templates', tplBody({ revenuePercentage: 30 }))).status).toBe(200)
  })

  it('validates fonts, accent color and cover style like the rules', async () => {
    const a = await newUser('a@example.com')
    expect((await a.c.call('POST', 'templates', tplBody({ fonts: { heading: 'x;}</style>', body: 'Inter' } }))).status).toBe(400)
    expect((await a.c.call('POST', 'templates', tplBody({ accentColor: 'red' }))).status).toBe(400)
    expect((await a.c.call('POST', 'templates', tplBody({ accentColor: '#12' }))).status).toBe(400)
    expect((await a.c.call('POST', 'templates', tplBody({ coverStyle: 'weird' }))).status).toBe(400)
    expect((await a.c.call('POST', 'templates', tplBody({ junk: 1 }))).status).toBe(400)
  })

  it('requires a premium account for the ai source', async () => {
    const a = await newUser('a@example.com')
    expect((await a.c.call('POST', 'templates', tplBody({ source: 'ai' }))).status).toBe(403)
    getDb().prepare("UPDATE users SET account_type = 'premium' WHERE uid = ?").run(a.uid)
    expect((await a.c.call('POST', 'templates', tplBody({ source: 'ai' }))).status).toBe(200)
  })

  it('hides unpublished templates from others; creator and published are readable', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    const { id } = (await a.c.call('POST', 'templates', tplBody())).json
    expect((await b.c.call('GET', `templates/${id}`)).status).toBe(404)
    expect((await b.c.call('GET', 'templates')).json.templates).toHaveLength(0)
    expect((await a.c.call('GET', 'templates?mine=1')).json.templates).toHaveLength(1)
    expect((await a.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 40 })).status).toBe(403)
    expect((await a.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })).status).toBe(200)
    expect((await b.c.call('GET', `templates/${id}`)).json).toMatchObject({ isPublished: true, revenuePercentage: 30 })
    expect((await b.c.call('GET', 'templates')).json.templates).toHaveLength(1)
    expect((await b.c.call('GET', 'templates?mine=1')).json.templates).toHaveLength(0)
  })

  it('only the creator can update, publish, unpublish or delete', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    const { id } = (await a.c.call('POST', 'templates', tplBody())).json
    await a.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    expect((await b.c.call('PATCH', `templates/${id}`, { name: 'hijack' })).status).toBe(403)
    expect((await b.c.call('POST', `templates/${id}/unpublish`, {})).status).toBe(403)
    expect((await b.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 10 })).status).toBe(403)
    expect((await b.c.call('DELETE', `templates/${id}`)).status).toBe(403)
    const anon = await new Client().init()
    expect((await anon.call('PATCH', `templates/${id}`, { name: 'x' })).status).toBe(401)
  })

  it('rejects changes to creatorId and usageCount, and enforces the share cap on update', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    const { id } = (await a.c.call('POST', 'templates', tplBody())).json
    expect((await a.c.call('PATCH', `templates/${id}`, { creatorId: b.uid })).status).toBe(403)
    expect((await a.c.call('PATCH', `templates/${id}`, { usageCount: 999 })).status).toBe(403)
    expect((await a.c.call('PATCH', `templates/${id}`, { revenuePercentage: 71 })).status).toBe(403)
    expect((await a.c.call('PATCH', `templates/${id}`, { revenuePercentage: 50 })).status).toBe(403)
    expect((await a.c.call('PATCH', `templates/${id}`, { accentColor: 'javascript:1' })).status).toBe(400)
    expect((await a.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 99 })).status).toBe(403)
    // same values are accepted (the client sends full objects)
    expect((await a.c.call('PATCH', `templates/${id}`, { creatorId: a.uid, usageCount: 0, name: 'Renamed' })).status).toBe(200)
    expect((await a.c.call('GET', `templates/${id}`)).json.name).toBe('Renamed')
  })

  it('requires unpublish before delete', async () => {
    const a = await newUser('a@example.com')
    const { id } = (await a.c.call('POST', 'templates', tplBody())).json
    await a.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    expect((await a.c.call('DELETE', `templates/${id}`)).status).toBe(403)
    expect((await a.c.call('POST', `templates/${id}/unpublish`, {})).status).toBe(200)
    expect((await a.c.call('DELETE', `templates/${id}`)).status).toBe(200)
    expect((await a.c.call('GET', `templates/${id}`)).status).toBe(404)
  })
})

describe('authorization: projects, drafts and usage', () => {
  it('projects are owner only', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    const anon = await new Client().init()
    const { id } = (await a.c.call('POST', 'projects', projBody({ templateId: 'classic', templateSource: 'builtin' }))).json
    expect((await a.c.call('GET', `projects/${id}`)).json).toMatchObject({ id, userId: a.uid, templateId: 'classic' })
    expect((await b.c.call('GET', `projects/${id}`)).status).toBe(404)
    expect((await b.c.call('PATCH', `projects/${id}`, { title: 'x' })).status).toBe(404)
    expect((await b.c.call('DELETE', `projects/${id}`)).status).toBe(404)
    expect((await anon.call('GET', `projects/${id}`)).status).toBe(401)
    expect((await b.c.call('GET', 'projects')).json.projects).toHaveLength(0)
    expect((await a.c.call('GET', 'projects')).json.projects).toHaveLength(1)
  })

  it('cannot create a project for someone else or change its owner', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    expect((await a.c.call('POST', 'projects', projBody({ templateId: 'classic', userId: b.uid }))).status).toBe(403)
    const { id } = (await a.c.call('POST', 'projects', projBody({ templateId: 'classic' }))).json
    expect((await a.c.call('PATCH', `projects/${id}`, { userId: b.uid })).status).toBe(403)
    expect((await a.c.call('PATCH', `projects/${id}`, { title: 'New' })).status).toBe(200)
    expect((await a.c.call('GET', `projects/${id}`)).json.title).toBe('New')
    expect((await a.c.call('DELETE', `projects/${id}`)).status).toBe(200)
  })

  it('drafts are per user', async () => {
    const a = await newUser('a@example.com')
    const b = await newUser('b@example.com')
    expect((await a.c.call('GET', 'drafts/me')).json.ebook).toBeNull()
    await a.c.call('PUT', 'drafts/me', { ebook: { title: 'Mine', chapters: [] } })
    expect((await a.c.call('GET', 'drafts/me')).json.ebook.title).toBe('Mine')
    expect((await b.c.call('GET', 'drafts/me')).json.ebook).toBeNull()
    expect((await new Client().init().then((c) => c.call('GET', 'drafts/me'))).status).toBe(401)
    await a.c.call('DELETE', 'drafts/me')
    expect((await a.c.call('GET', 'drafts/me')).json.ebook).toBeNull()
  })

  it('counts usage once per user, server side, and never for the creator', async () => {
    const a = await newUser('creator@example.com')
    const b = await newUser('user@example.com')
    const { id: tid } = (await a.c.call('POST', 'templates', tplBody())).json
    // unpublished: no count
    await b.c.call('POST', 'projects', projBody({ templateId: tid }))
    expect(getDb().prepare('SELECT usage_count FROM templates WHERE id = ?').get(tid)).toEqual({ usage_count: 0 })
    await a.c.call('POST', `templates/${tid}/publish`, { revenuePercentage: 30 })
    // creator's own use: no count
    await a.c.call('POST', 'projects', projBody({ templateId: tid }))
    expect((await a.c.call('GET', `templates/${tid}`)).json.usageCount).toBe(0)
    // other user: counted the first time they start a project from it
    const p1 = (await b.c.call('POST', 'projects', projBody({ templateId: tid }))).json.id
    expect((await a.c.call('GET', `templates/${tid}`)).json.usageCount).toBe(1)
    // editing, re-saving, repeated PATCH, and deleting do not change it
    await b.c.call('PATCH', `projects/${p1}`, { title: 'Edit 1' })
    await b.c.call('PATCH', `projects/${p1}`, { title: 'Edit 2', templateId: tid })
    await b.c.call('DELETE', `projects/${p1}`)
    expect((await a.c.call('GET', `templates/${tid}`)).json.usageCount).toBe(1)
    // more projects (or duplicates) by the same user do not inflate the count
    await b.c.call('POST', 'projects', projBody({ templateId: tid }))
    await b.c.call('POST', 'projects', projBody({ templateId: tid, templateSource: 'builtin' }))
    expect((await a.c.call('GET', `templates/${tid}`)).json.usageCount).toBe(1)
    // a second user counts
    const c = await newUser('third@example.com')
    await c.c.call('POST', 'projects', projBody({ templateId: tid }))
    expect((await a.c.call('GET', `templates/${tid}`)).json.usageCount).toBe(2)
    const usage = (await a.c.call('GET', `templates/${tid}/usage`)).json.usage
    expect(usage).toHaveLength(2)
    expect(new Set(usage.map((u: { userId: string }) => u.userId)).size).toBe(2)
  })

  it('the client cannot bump usage by writing the template', async () => {
    const a = await newUser('creator@example.com')
    const b = await newUser('user@example.com')
    const { id } = (await a.c.call('POST', 'templates', tplBody())).json
    await a.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    expect((await b.c.call('PATCH', `templates/${id}`, { usageCount: 1 })).status).toBe(403)
    expect((await a.c.call('PATCH', `templates/${id}`, { usageCount: 1 })).status).toBe(403)
  })

  it('usage logs are visible to the creator and the user, not strangers', async () => {
    const a = await newUser('creator@example.com')
    const b = await newUser('user@example.com')
    const s = await newUser('stranger@example.com')
    const { id } = (await a.c.call('POST', 'templates', tplBody())).json
    await a.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    await b.c.call('POST', 'projects', projBody({ templateId: id }))
    expect((await a.c.call('GET', `templates/${id}/usage`)).json.usage).toHaveLength(1)
    expect((await b.c.call('GET', `templates/${id}/usage`)).json.usage).toHaveLength(1)
    expect((await s.c.call('GET', `templates/${id}/usage`)).json.usage).toHaveLength(0)
  })
})

describe('authorization: suggestions', () => {
  async function setup() {
    const creator = await newUser('creator@example.com', 'Creator')
    const other = await newUser('other@example.com', 'Other')
    const stranger = await newUser('stranger@example.com')
    const { id } = (await creator.c.call('POST', 'templates', tplBody())).json
    return { creator, other, stranger, id }
  }
  const sug = (over: Record<string, unknown> = {}) => ({
    title: 'Better color', description: 'Use teal', changes: 'accent', patch: { accentColor: '#008080', name: 'Renamed', evil: 1 }, ...over,
  })

  it('needs a published template and a non-creator', async () => {
    const { creator, other, id } = await setup()
    expect((await other.c.call('POST', `templates/${id}/suggestions`, sug())).status).toBe(404)
    await creator.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    expect((await creator.c.call('POST', `templates/${id}/suggestions`, sug())).status).toBe(403)
    expect((await other.c.call('POST', `templates/${id}/suggestions`, sug({ title: '' }))).status).toBe(400)
    expect((await other.c.call('POST', `templates/${id}/suggestions`, sug())).status).toBe(200)
    expect((await new Client().init().then((c) => c.call('POST', `templates/${id}/suggestions`, sug()))).status).toBe(401)
  })

  it('is readable only by the suggester and the creator', async () => {
    const { creator, other, stranger, id } = await setup()
    await creator.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    await other.c.call('POST', `templates/${id}/suggestions`, sug())
    expect((await creator.c.call('GET', `templates/${id}/suggestions?as=creator`)).json.suggestions).toHaveLength(1)
    expect((await other.c.call('GET', `templates/${id}/suggestions?as=mine`)).json.suggestions).toHaveLength(1)
    expect((await stranger.c.call('GET', `templates/${id}/suggestions?as=mine`)).json.suggestions).toHaveLength(0)
    expect((await stranger.c.call('GET', `templates/${id}/suggestions?as=creator`)).json.suggestions).toHaveLength(0)
    expect((await other.c.call('GET', `templates/${id}/suggestions?as=creator`)).json.suggestions).toHaveLength(0)
    expect((await creator.c.call('GET', 'suggestions/pending-counts')).json.counts).toEqual({ [id]: 1 })
  })

  it('only the creator resolves, once, applying only the sanitised patch', async () => {
    const { creator, other, id } = await setup()
    await creator.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    const { id: sid } = (await other.c.call('POST', `templates/${id}/suggestions`, sug())).json
    expect((await other.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: true })).status).toBe(403)
    expect((await creator.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: 'yes' })).status).toBe(400)
    expect((await creator.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: true })).status).toBe(200)
    const t = (await creator.c.call('GET', `templates/${id}`)).json
    expect(t).toMatchObject({ accentColor: '#008080', name: 'Renamed', version: 2, creatorId: creator.uid, usageCount: 0 })
    expect(t.evil).toBeUndefined()
    expect((await creator.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: false })).status).toBe(409)
    expect((await other.c.call('GET', `templates/${id}/suggestions?as=mine`)).json.suggestions[0].status).toBe('approved')
    expect((await creator.c.call('GET', 'suggestions/pending-counts')).json.counts).toEqual({})
  })

  it('rejection leaves the template untouched', async () => {
    const { creator, other, id } = await setup()
    await creator.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    const { id: sid } = (await other.c.call('POST', `templates/${id}/suggestions`, sug())).json
    await creator.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: false })
    const t = (await creator.c.call('GET', `templates/${id}`)).json
    expect(t).toMatchObject({ accentColor: '#112233', name: 'My Template', version: 1 })
  })

  it('the suggester can withdraw only while pending', async () => {
    const { creator, other, stranger, id } = await setup()
    await creator.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })
    const { id: s1 } = (await other.c.call('POST', `templates/${id}/suggestions`, sug())).json
    const { id: s2 } = (await other.c.call('POST', `templates/${id}/suggestions`, sug())).json
    expect((await stranger.c.call('DELETE', `templates/${id}/suggestions/${s1}`)).status).toBe(404)
    expect((await creator.c.call('DELETE', `templates/${id}/suggestions/${s1}`)).status).toBe(403)
    expect((await other.c.call('DELETE', `templates/${id}/suggestions/${s1}`)).status).toBe(200)
    await creator.c.call('POST', `templates/${id}/suggestions/${s2}/resolve`, { approve: false })
    expect((await other.c.call('DELETE', `templates/${id}/suggestions/${s2}`)).status).toBe(403)
  })
})

describe('misc', () => {
  it('returns 404 for unknown routes and 405 for wrong methods', async () => {
    const c = await new Client().init()
    expect((await c.call('GET', 'nope')).status).toBe(404)
    const res = await c.call('GET', 'auth/login')
    expect(res.status).toBe(405)
  })
})

describe('backend selection', () => {
  it('parses NEXT_PUBLIC_BACKEND and falls back to firebase', () => {
    expect(parseBackend('custom')).toBe('custom')
    expect(parseBackend('firebase')).toBe('firebase')
    expect(parseBackend(undefined)).toBe('firebase')
    expect(parseBackend('')).toBe('firebase')
    expect(parseBackend('Custom')).toBe('firebase')
    expect(parseBackend('nope')).toBe('firebase')
  })

  it('getBackend reads the env and ignores localStorage', () => {
    const g = globalThis as { window?: unknown }
    const prev = g.window
    g.window = { localStorage: { getItem: () => 'firebase' } }
    try {
      expect(getBackend()).toBe('custom')
    } finally {
      if (prev === undefined) delete g.window
      else g.window = prev
    }
  })

  it('answers 404 JSON for every method when the backend is firebase', async () => {
    process.env.NEXT_PUBLIC_BACKEND = 'firebase'
    try {
      for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
        const res = await handleBackendRequest(new Request('http://localhost/api/backend/health', { method }))
        expect(res.status).toBe(404)
        expect(await res.json()).toEqual({ error: 'Not found' })
      }
    } finally {
      process.env.NEXT_PUBLIC_BACKEND = 'custom'
    }
    const ok = await handleBackendRequest(new Request('http://localhost/api/backend/health'))
    expect(ok.status).toBe(200)
  })
})
