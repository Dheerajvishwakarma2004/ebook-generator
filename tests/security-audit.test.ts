// @vitest-environment node
// Attack-style tests for the custom backend and the book routes. Each block names the
// finding it covers in docs/internal/SECURITY_AUDIT.md.
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ebook-audit-'))
process.env.CUSTOM_DB_PATH = path.join(dir, 'audit.db')
process.env.NEXT_PUBLIC_BACKEND = 'custom'

import { handleBackendRequest, routeList } from '@/lib/server/api'
import { closeDb, getDb, resolveDbPath } from '@/lib/server/db'
import { resetRateLimits } from '@/lib/server/rate-limit'
import { needsRehash, verifyPassword, sessionCookie, csrfCookie } from '@/lib/server/security'
import { POST as compilePost } from '@/app/api/compile-ebook/route'
import { POST as exportPost } from '@/app/api/export/route'
import { readZip } from '@/lib/ebook/zip'
import { securityHeaders, contentSecurityPolicy } from '../security-headers.mjs'

const ORIGIN = 'http://localhost:3000'

class Client {
  cookies: Record<string, string> = {}
  async call(
    method: string,
    p: string,
    body?: unknown,
    opts: { csrf?: string | false; origin?: string | null; raw?: string; type?: string } = {}
  ) {
    const headers: Record<string, string> = {}
    if (body !== undefined || opts.raw !== undefined) headers['content-type'] = opts.type ?? 'application/json'
    const jar = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ')
    if (jar) headers.cookie = jar
    if (method !== 'GET') {
      if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN
      if (opts.csrf !== false) {
        const token = opts.csrf ?? this.cookies.ebook_csrf
        if (token) headers['x-csrf-token'] = token
      }
    }
    const res = await handleBackendRequest(
      new Request(`${ORIGIN}/api/backend/${p}`, {
        method,
        headers,
        body: opts.raw !== undefined ? opts.raw : body === undefined ? undefined : JSON.stringify(body),
      })
    )
    const setCookies = res.headers.getSetCookie()
    for (const c of setCookies) {
      const [pair, ...attrs] = c.split(';')
      const i = pair.indexOf('=')
      if (attrs.some((a) => a.trim() === 'Max-Age=0')) delete this.cookies[pair.slice(0, i)]
      else this.cookies[pair.slice(0, i)] = pair.slice(i + 1)
    }
    const text = await res.text()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper reads arbitrary JSON
    let json: any = null
    try {
      json = JSON.parse(text)
    } catch {
      json = null
    }
    return { status: res.status, json, text, setCookies, headers: res.headers }
  }
  async init() {
    await this.call('GET', 'csrf')
    return this
  }
}

async function user(email: string, name = 'User') {
  const c = await new Client().init()
  const res = await c.call('POST', 'auth/signup', { email, password: 'password123', displayName: name })
  expect(res.status).toBe(200)
  return { c, uid: res.json.user.uid as string }
}

const tpl = (over: Record<string, unknown> = {}) => ({
  name: 'T',
  description: 'd',
  category: 'General',
  coverStyle: 'classic',
  fonts: { heading: 'Georgia, serif', body: 'Georgia, serif' },
  accentColor: '#112233',
  accentBg: 'from-slate-900 to-slate-950',
  defaultContent: { title: 't', author: 'a', subtitle: '', chapters: [{ id: '1', title: 'c', content: 'x' }] },
  isPublished: false,
  usageCount: 0,
  revenuePercentage: 30,
  tags: [],
  ...over,
})

async function published(owner: Client) {
  const { id } = (await owner.call('POST', 'templates', tpl())).json
  expect((await owner.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })).status).toBe(200)
  return id as string
}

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

describe('A1 session handling', () => {
  it('sets HttpOnly SameSite session cookie, readable CSRF cookie, Secure when configured', async () => {
    const c = await new Client().init()
    const res = await c.call('POST', 'auth/signup', { email: 's@example.com', password: 'password123', displayName: 'S' })
    const session = res.setCookies.find((x) => x.startsWith('ebook_session='))!
    const csrf = res.setCookies.find((x) => x.startsWith('ebook_csrf='))!
    expect(session).toMatch(/HttpOnly/)
    expect(session).toMatch(/SameSite=Lax/)
    expect(session).toMatch(/Path=\//)
    expect(csrf).not.toMatch(/HttpOnly/)
    process.env.CUSTOM_COOKIE_SECURE = 'true'
    expect(sessionCookie('x')).toMatch(/; Secure/)
    expect(csrfCookie('x')).toMatch(/; Secure/)
    delete process.env.CUSTOM_COOKIE_SECURE
  })

  it('rotates the session on login and invalidates the old token', async () => {
    const { c } = await user('rot@example.com')
    const before = c.cookies.ebook_session
    const res = await c.call('POST', 'auth/login', { email: 'rot@example.com', password: 'password123' })
    expect(res.status).toBe(200)
    expect(c.cookies.ebook_session).not.toBe(before)
    const replay = new Client()
    replay.cookies = { ebook_session: before }
    expect((await replay.call('GET', 'auth/me')).json.user).toBeNull()
  })

  it('logout invalidates the session server side (a stolen cookie stops working)', async () => {
    const { c } = await user('out@example.com')
    const stolen = c.cookies.ebook_session
    expect((await c.call('POST', 'auth/logout', {})).status).toBe(200)
    const thief = new Client()
    thief.cookies = { ebook_session: stolen }
    expect((await thief.call('GET', 'projects')).status).toBe(401)
  })

  it('expired sessions are rejected and removed', async () => {
    const { c } = await user('exp@example.com')
    getDb().exec('UPDATE sessions SET expires_at = 1')
    expect((await c.call('GET', 'projects')).status).toBe(401)
    expect(getDb().prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 })
  })

  it('upgrades a legacy N=16384 hash on login', async () => {
    const { uid } = await user('legacy@example.com')
    const crypto = await import('node:crypto')
    const salt = crypto.randomBytes(16)
    const hash = crypto.scryptSync('password123', salt, 64, { N: 16384, r: 8, p: 1 })
    const legacy = ['scrypt', 16384, 8, 1, salt.toString('base64'), hash.toString('base64')].join('$')
    getDb().prepare('UPDATE users SET password_hash = ? WHERE uid = ?').run(legacy, uid)
    expect(needsRehash(legacy)).toBe(true)
    const c = await new Client().init()
    expect((await c.call('POST', 'auth/login', { email: 'legacy@example.com', password: 'password123' })).status).toBe(200)
    const stored = (getDb().prepare('SELECT password_hash FROM users WHERE uid = ?').get(uid) as { password_hash: string }).password_hash
    expect(stored).not.toBe(legacy)
    expect(needsRehash(stored)).toBe(false)
  })

  it('refuses absurd scrypt parameters from a tampered row instead of allocating them', async () => {
    expect(await verifyPassword('x', 'scrypt$1073741824$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(88))).toBe(false)
  })
})

describe('A2 CSRF, Origin and content type on every mutating route', () => {
  const mutating = routeList().filter((r) => r.method !== 'GET')
  const fill = (p: string) => p.replace(/:[a-z]+/g, 'abc123')

  it('lists the expected routes', () => {
    expect(mutating.length).toBeGreaterThanOrEqual(15)
  })

  it.each(mutating)('$method $path rejects missing CSRF, forged CSRF and foreign Origin', async ({ method, path: p }) => {
    const { c } = await user(`csrf-${method}-${p.replace(/\W/g, '')}@example.com`)
    const url = fill(p)
    expect((await c.call(method, url, {}, { csrf: false })).json.error.code).toBe('csrf')
    expect((await c.call(method, url, {}, { csrf: 'forged-token-value-123456' })).json.error.code).toBe('csrf')
    expect((await c.call(method, url, {}, { origin: 'https://evil.example' })).json.error.code).toBe('bad-origin')
    expect((await c.call(method, url, {}, { origin: null })).json.error.code).toBe('bad-origin')
    expect((await c.call(method, url, undefined, { raw: 'a=1', type: 'application/x-www-form-urlencoded' })).status).toBe(415)
  })
})

describe('A3 input size limits', () => {
  it('rejects oversized auth and book bodies with 413 before parsing', async () => {
    const { c } = await user('big@example.com')
    const big = 'x'.repeat(5 * 1024 * 1024)
    expect((await c.call('POST', 'auth/login', undefined, { raw: JSON.stringify({ email: 'a', password: 'x'.repeat(20_000) }) })).status).toBe(413)
    expect((await c.call('POST', 'projects', undefined, { raw: JSON.stringify({ templateId: 'x', chapters: [{ content: big }] }) })).status).toBe(413)
    expect((await c.call('PUT', 'drafts/me', undefined, { raw: JSON.stringify({ ebook: { chapters: [{ content: big }] } }) })).status).toBe(413)
  })

  it('applies the compile limits to stored projects, templates and drafts', async () => {
    const { c } = await user('lim@example.com')
    const tooMany = Array.from({ length: 201 }, (_, i) => ({ id: String(i), title: 't', content: '' }))
    expect((await c.call('POST', 'projects', { templateId: 'classic-novel', chapters: tooMany })).status).toBe(400)
    expect((await c.call('POST', 'projects', { templateId: 'classic-novel', chapters: [{ title: 1 }] })).status).toBe(400)
    expect((await c.call('POST', 'projects', { templateId: 'classic-novel', title: 'x'.repeat(201) })).status).toBe(400)
    expect((await c.call('POST', 'templates', tpl({ defaultContent: { title: 't', chapters: tooMany } }))).status).toBe(400)
    expect((await c.call('PUT', 'drafts/me', { ebook: { title: 't', chapters: 'nope' } })).status).toBe(400)
    expect((await c.call('POST', 'projects', { templateId: 'classic-novel', elementPositions: { title: { x: 500 } } })).status).toBe(400)
    expect((await c.call('POST', 'projects', { templateId: 'classic-novel', customizations: { style: { fonts: { heading: '}</style>', body: 'a' }, accentColor: '#fff', coverStyle: 'classic' } } })).status).toBe(400)
    expect((await c.call('POST', 'projects', { templateId: 'classic-novel', customizations: { evil: 1 } })).status).toBe(400)
  })

  it('drops unknown chapter keys instead of storing them', async () => {
    const { c } = await user('keys@example.com')
    const { id } = (await c.call('POST', 'projects', { templateId: 'classic-novel', chapters: [{ id: '1', title: 't', content: 'c', __proto__x: 1, extra: 'y' }] })).json
    expect((await c.call('GET', `projects/${id}`)).json.chapters).toEqual([{ id: '1', title: 't', content: 'c' }])
  })

  it('caps pending suggestions per user and template', async () => {
    const a = await user('cap-a@example.com')
    const b = await user('cap-b@example.com')
    const id = await published(a.c)
    for (let i = 0; i < 5; i++) expect((await b.c.call('POST', `templates/${id}/suggestions`, { title: `t${i}`, description: 'd' })).status).toBe(200)
    expect((await b.c.call('POST', `templates/${id}/suggestions`, { title: 'six', description: 'd' })).status).toBe(429)
  })
})

describe('A4 SQL injection', () => {
  const payloads = ["' OR '1'='1", "x'; DROP TABLE users; --", '1 UNION SELECT * FROM users', '%27%20OR%201%3D1']

  it.each(payloads)('treats %s as data in login, ids and query strings', async (payload) => {
    const a = await user('sqli@example.com')
    const anon = await new Client().init()
    expect((await anon.call('POST', 'auth/login', { email: payload, password: payload })).status).toBe(401)
    expect((await anon.call('POST', 'auth/login', { email: `sqli@example.com${payload}`, password: 'password123' })).status).toBe(401)
    const enc = encodeURIComponent(payload)
    expect((await a.c.call('GET', `templates/${enc}`)).status).toBe(404)
    expect((await a.c.call('GET', `projects/${enc}`)).status).toBe(404)
    expect((await a.c.call('GET', `templates/${enc}/suggestions?as=${enc}`)).json.suggestions).toEqual([])
    expect((await a.c.call('GET', `templates?limit=${enc}`)).status).toBe(200)
    expect((await a.c.call('PATCH', `users/${a.uid}`, { bio: payload })).status).toBe(200)
    expect(getDb().prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 })
  })

  it('every query in the adapters is parameterised (no template literals with input)', () => {
    for (const file of ['lib/server/store/sqlite.ts', 'lib/server/store/postgres.ts']) {
      const src = fs.readFileSync(file, 'utf8')
      // The only interpolations allowed in SQL are fixed column lists, placeholders and FOR UPDATE
      const interpolated = [...src.matchAll(/`[^`]*\b(SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{([^}]+)\}[^`]*`/g)].map((m) => m[2].trim())
      for (const expr of interpolated) expect(expr, `${file}: ${expr}`).toMatch(/^(sets\.join\(', '\)|values\.length|lock\(opts\))$/)
    }
  })
})

describe('A5 authorization (IDOR) matches firestore.rules', () => {
  it('projects, drafts and profiles of another user are invisible and immutable', async () => {
    const a = await user('idor-a@example.com')
    const b = await user('idor-b@example.com')
    const { id } = (await a.c.call('POST', 'projects', { templateId: 'classic-novel', title: 'secret' })).json
    await a.c.call('PUT', 'drafts/me', { ebook: { title: 'draft', chapters: [] } })
    expect((await b.c.call('GET', `projects/${id}`)).status).toBe(404)
    expect((await b.c.call('PATCH', `projects/${id}`, { title: 'pwned' })).status).toBe(404)
    expect((await b.c.call('DELETE', `projects/${id}`)).status).toBe(404)
    expect((await b.c.call('GET', 'drafts/me')).json.ebook).toBeNull()
    expect((await b.c.call('GET', `users/${a.uid}`)).status).toBe(404)
    expect((await b.c.call('PATCH', `users/${a.uid}`, { displayName: 'x' })).status).toBe(403)
    expect((await a.c.call('GET', `projects/${id}`)).json.title).toBe('secret')
  })

  it('templates: drafts hidden, only the creator edits; suggestions and usage scoped', async () => {
    const a = await user('t-a@example.com')
    const b = await user('t-b@example.com')
    const s = await user('t-s@example.com')
    const { id: draftId } = (await a.c.call('POST', 'templates', tpl())).json
    expect((await b.c.call('GET', `templates/${draftId}`)).status).toBe(404)
    expect((await b.c.call('GET', `templates/${draftId}/usage`)).status).toBe(404)
    expect((await b.c.call('POST', `templates/${draftId}/suggestions`, { title: 't', description: 'd' })).status).toBe(404)
    const id = await published(a.c)
    expect((await b.c.call('PATCH', `templates/${id}`, { name: 'x' })).status).toBe(403)
    const { id: sid } = (await b.c.call('POST', `templates/${id}/suggestions`, { title: 't', description: 'd' })).json
    // stranger cannot read, resolve or withdraw it
    expect((await s.c.call('GET', `templates/${id}/suggestions?as=creator`)).json.suggestions).toEqual([])
    expect((await s.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: true })).status).toBe(404)
    expect((await s.c.call('DELETE', `templates/${id}/suggestions/${sid}`)).status).toBe(404)
    // suggester cannot approve their own suggestion; creator cannot withdraw it
    expect((await b.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: true })).status).toBe(403)
    expect((await a.c.call('DELETE', `templates/${id}/suggestions/${sid}`)).status).toBe(403)
    // usage log visible to creator and the user who produced it only
    await b.c.call('POST', 'projects', { templateId: id, title: 'b book' })
    expect((await a.c.call('GET', `templates/${id}/usage`)).json.usage).toHaveLength(1)
    expect((await b.c.call('GET', `templates/${id}/usage`)).json.usage).toHaveLength(1)
    expect((await s.c.call('GET', `templates/${id}/usage`)).json.usage).toHaveLength(0)
    // pending counts only for the creator's own templates
    expect((await a.c.call('GET', 'suggestions/pending-counts')).json.counts).toEqual({ [id]: 1 })
    expect((await s.c.call('GET', 'suggestions/pending-counts')).json.counts).toEqual({})
  })

  it('every non-public route requires a session', async () => {
    const anon = await new Client().init()
    const open = new Set(['GET health', 'GET csrf', 'GET auth/me', 'POST auth/signup', 'POST auth/login', 'POST auth/logout', 'POST auth/password-reset-request'])
    for (const r of routeList()) {
      if (open.has(`${r.method} ${r.path}`)) continue
      const res = await anon.call(r.method, r.path.replace(/:[a-z]+/g, 'abc123'), r.method === 'GET' ? undefined : {})
      expect(res.status, `${r.method} ${r.path}`).toBe(401)
    }
  })
})

describe('A6 mass assignment', () => {
  it('signup ignores privileged fields', async () => {
    const c = await new Client().init()
    const res = await c.call('POST', 'auth/signup', {
      email: 'mass@example.com', password: 'password123', displayName: 'M',
      accountType: 'premium', tier: 'creator', totalEarnings: 1e6, uid: 'chosen',
    })
    expect(res.json.profile).toMatchObject({ accountType: 'free', tier: 'standard', totalEarnings: 0 })
    expect(res.json.user.uid).not.toBe('chosen')
  })

  it.each(['accountType', 'tier', 'totalEarnings', 'premium', 'uid', 'email', 'passwordHash', 'createdAt'])(
    'PATCH users rejects %s',
    async (field) => {
      const a = await user(`m-${field.toLowerCase()}@example.com`)
      expect((await a.c.call('PATCH', `users/${a.uid}`, { [field]: 'premium' })).status).toBe(403)
      expect((await a.c.call('GET', `users/${a.uid}`)).json.accountType).toBe('free')
    }
  )

  it('templates: creatorName is the account name, share is fixed, owner and usage immutable', async () => {
    const a = await user('mt-a@example.com', 'Real Name')
    const b = await user('mt-b@example.com')
    const { id } = (await a.c.call('POST', 'templates', tpl({ creatorName: 'Official Staff' }))).json
    expect((await a.c.call('GET', `templates/${id}`)).json.creatorName).toBe('Real Name')
    expect((await a.c.call('PATCH', `templates/${id}`, { creatorName: 'Staff' })).status).toBe(200)
    expect((await a.c.call('GET', `templates/${id}`)).json.creatorName).toBe('Real Name')
    expect((await a.c.call('PATCH', `templates/${id}`, { revenuePercentage: 70 })).status).toBe(403)
    expect((await a.c.call('PATCH', `templates/${id}`, { creatorId: b.uid })).status).toBe(403)
    expect((await a.c.call('PATCH', `templates/${id}`, { usageCount: 1000 })).status).toBe(403)
    expect((await a.c.call('PATCH', `templates/${id}`, { earnings: 5 })).status).toBe(400)
    expect((await a.c.call('POST', 'templates', tpl({ accentBg: '"><script>alert(1)</script>' }))).status).toBe(400)
  })

  it('projects: userId cannot be forged; usage counts unique users only', async () => {
    const a = await user('mp-a@example.com')
    const b = await user('mp-b@example.com')
    const id = await published(a.c)
    expect((await b.c.call('POST', 'projects', { templateId: id, userId: a.uid })).status).toBe(403)
    for (let i = 0; i < 5; i++) await b.c.call('POST', 'projects', { templateId: id, title: `copy ${i}` })
    expect((await a.c.call('GET', `templates/${id}`)).json.usageCount).toBe(1)
  })

  it('photoURL must be https (no javascript: or data: URLs)', async () => {
    const a = await user('photo@example.com')
    for (const v of ['javascript:alert(1)', 'data:text/html,x', 'http://x" onerror="y']) {
      expect((await a.c.call('PATCH', `users/${a.uid}`, { photoURL: v })).status).toBe(400)
    }
    expect((await a.c.call('PATCH', `users/${a.uid}`, { photoURL: 'https://example.com/a.png' })).status).toBe(200)
  })
})

describe('A7 user enumeration and error leakage', () => {
  it('login answers the same for unknown email and wrong password', async () => {
    await user('known@example.com')
    const c = await new Client().init()
    const unknown = await c.call('POST', 'auth/login', { email: 'nobody@example.com', password: 'whatever1' })
    const wrong = await c.call('POST', 'auth/login', { email: 'known@example.com', password: 'whatever1' })
    expect(unknown.status).toBe(wrong.status)
    expect(unknown.json).toEqual(wrong.json)
    const r1 = await c.call('POST', 'auth/password-reset-request', { email: 'nobody@example.com' })
    const r2 = await c.call('POST', 'auth/password-reset-request', { email: 'known@example.com' })
    expect(r1.json).toEqual(r2.json)
  })

  it('error responses never include stack traces, SQL or file paths', async () => {
    const { c } = await user('leak@example.com')
    const responses = [
      await c.call('POST', 'projects', undefined, { raw: '{"broken' }),
      await c.call('POST', 'templates', { name: 1 }),
      await c.call('GET', 'templates/%E0%A4%A'),
      await c.call('GET', 'nope/nope'),
    ]
    for (const r of responses) {
      expect(r.text).not.toMatch(/SQLITE|sqlite|at \w+ \(|\/projects\/|node_modules|stack/i)
    }
  })
})

describe('A8 CUSTOM_DB_PATH traversal', () => {
  it('only accepts database files outside served or build directories', () => {
    const cwd = '/srv/app'
    expect(resolveDbPath(undefined, cwd)).toBe('/srv/app/.data/ebook.db')
    expect(resolveDbPath(':memory:', cwd)).toBe(':memory:')
    expect(resolveDbPath('/var/lib/ebook/app.sqlite', cwd)).toBe('/var/lib/ebook/app.sqlite')
    expect(() => resolveDbPath('public/ebook.db', cwd)).toThrow()
    expect(() => resolveDbPath('./.next/x.db', cwd)).toThrow()
    expect(() => resolveDbPath('../app/public/../public/a.db', cwd)).toThrow()
    expect(() => resolveDbPath('/etc/passwd', cwd)).toThrow()
    expect(() => resolveDbPath('data/x.db\0.txt', cwd)).toThrow()
    expect(() => resolveDbPath('.env.local', cwd)).toThrow()
  })
})

describe('A9 XSS in compiled output and previews', () => {
  const xss = '<img src=x onerror=alert(1)><script>alert(2)</script>"\'><svg onload=alert(3)>'
  const req = (body: unknown, extra: Record<string, string> = {}) =>
    new Request('http://localhost/api/compile-ebook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...extra },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })

  it('escapes every user string in the HTML book', async () => {
    const res = await compilePost(req({ title: xss, author: xss, subtitle: xss, chapters: [{ id: '1', title: xss, content: `${xss}\n- ${xss}\n## ${xss}` }] }))
    const { html } = await res.json()
    expect(html).not.toMatch(/<img|<script>alert|<svg/)
    expect(html).toContain('&lt;script&gt;')
  })

  it('rejects style injection through fonts and colours', async () => {
    const base = { title: 't', author: 'a', chapters: [{ id: '1', title: 't', content: 'c' }] }
    for (const style of [
      { fonts: { heading: 'x}</style><script>alert(1)</script>', body: 'a' }, accentColor: '#fff', coverStyle: 'classic' },
      { fonts: { heading: 'a', body: 'a' }, accentColor: 'red;background:url(javascript:1)', coverStyle: 'classic' },
    ]) {
      expect((await compilePost(req({ ...base, style }))).status).toBe(400)
    }
  })

  it('EPUB output is escaped too', async () => {
    const res = await exportPost(
      new Request('http://localhost/api/export', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ format: 'epub', title: xss, author: 'a', chapters: [{ id: '1', title: xss, content: xss }] }),
      })
    )
    expect(res.status).toBe(200)
    const files = readZip(Buffer.from(await res.arrayBuffer()))
    for (const f of files) expect(f.data.toString('utf8')).not.toMatch(/<img|<script>alert|<svg/)
  })
})

describe('A10 DoS through the compile and export routes', () => {
  const big = (bytes: number, ct = 'application/json') =>
    new Request('http://localhost/api/compile-ebook', { method: 'POST', headers: { 'content-type': ct }, body: 'x'.repeat(bytes) })

  it('rejects bodies over 4 MB with 413 and non-JSON with 415', async () => {
    expect((await compilePost(big(4 * 1024 * 1024 + 1))).status).toBe(413)
    expect((await exportPost(big(4 * 1024 * 1024 + 1))).status).toBe(413)
    expect((await compilePost(big(10, 'text/plain'))).status).toBe(415)
  })

  it('rejects too many chapters and too much text', async () => {
    const chapters = Array.from({ length: 201 }, (_, i) => ({ id: String(i), title: 't', content: 'c' }))
    const r1 = new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 't', author: 'a', chapters }) })
    expect((await compilePost(r1)).status).toBe(400)
    const huge = Array.from({ length: 11 }, (_, i) => ({ id: String(i), title: 't', content: 'x'.repeat(199_999) }))
    const r2 = new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 't', author: 'a', chapters: huge }) })
    expect((await compilePost(r2)).status).toBe(400)
  })

  it('rate limits one caller', async () => {
    const body = JSON.stringify({ format: 'html', title: 't', author: 'a', chapters: [{ id: '1', title: 't', content: 'c' }] })
    const statuses: number[] = []
    for (let i = 0; i < 65; i++) {
      const res = await exportPost(new Request('http://localhost/api/export', { method: 'POST', headers: { 'content-type': 'application/json', cookie: 'ebook_session=attacker' }, body }))
      statuses.push(res.status)
    }
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true)
    expect(statuses.at(-1)).toBe(429)
  })

  it('export downloads are attachments with a safe file name', async () => {
    const res = await exportPost(
      new Request('http://localhost/api/export', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ format: 'html', title: '../../x"\r\nSet-Cookie: a=b', author: 'a', chapters: [{ id: '1', title: 't', content: 'c' }] }),
      })
    )
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="x-set-cookie-ab.html"')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    const bad = await exportPost(new Request('http://localhost/api/export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ format: 'exe', title: 't', author: 'a', chapters: [{}] }) }))
    expect(bad.status).toBe(400)
  })
})

describe('A11 security headers', () => {
  it('sets CSP with frame-ancestors none, nosniff, referrer policy and friends', () => {
    const headers = Object.fromEntries(securityHeaders().map((h: { key: string; value: string }) => [h.key, h.value]))
    expect(headers['Content-Security-Policy']).toContain("frame-ancestors 'none'")
    expect(headers['Content-Security-Policy']).toContain("object-src 'none'")
    expect(headers['Content-Security-Policy']).toContain("base-uri 'self'")
    expect(headers['Content-Security-Policy']).not.toContain("'unsafe-eval'")
    expect(headers['X-Content-Type-Options']).toBe('nosniff')
    expect(headers['X-Frame-Options']).toBe('DENY')
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
    expect(contentSecurityPolicy({ dev: true })).toContain("'unsafe-eval'")
  })
})
