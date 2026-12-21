// @vitest-environment node
// Runs the same API flows against every data-access adapter. SQLite always runs.
// PostgreSQL runs when TEST_POSTGRES_URL points at a real, empty database, e.g.
//   TEST_POSTGRES_URL=postgres://user:pass@127.0.0.1:5432/ebook_test pnpm test tests/store-contract.test.ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ebook-contract-'))
process.env.CUSTOM_DB_PATH = path.join(dir, 'contract.db')
process.env.NEXT_PUBLIC_BACKEND = 'custom'

import { handleBackendRequest } from '@/lib/server/api'
import { getStore } from '@/lib/server/store'
import { closeDb, getDb } from '@/lib/server/db'
import { resetRateLimits } from '@/lib/server/rate-limit'

const ORIGIN = 'http://localhost:3000'
const TABLES = ['suggestions', 'template_usage', 'user_drafts', 'user_projects', 'templates', 'sessions', 'users']

class Client {
  cookies: Record<string, string> = {}
  async call(method: string, p: string, body?: unknown) {
    const headers: Record<string, string> = { origin: ORIGIN }
    if (body !== undefined) headers['content-type'] = 'application/json'
    const jar = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ')
    if (jar) headers.cookie = jar
    if (method !== 'GET' && this.cookies.ebook_csrf) headers['x-csrf-token'] = this.cookies.ebook_csrf
    const res = await handleBackendRequest(new Request(`${ORIGIN}/api/backend/${p}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }))
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(';')
      const i = pair.indexOf('=')
      if (attrs.some((a) => a.trim() === 'Max-Age=0')) delete this.cookies[pair.slice(0, i)]
      else this.cookies[pair.slice(0, i)] = pair.slice(i + 1)
    }
    return { status: res.status, json: await res.json().catch(() => null) }
  }
}

async function signup(email: string, name = 'User') {
  const c = new Client()
  await c.call('GET', 'csrf')
  const res = await c.call('POST', 'auth/signup', { email, password: 'password123', displayName: name })
  expect(res.status).toBe(200)
  return { c, uid: res.json.user.uid as string }
}

const tpl = {
  name: 'Contract', description: 'd', category: 'General', coverStyle: 'modern',
  fonts: { heading: 'Georgia, serif', body: 'Inter, sans-serif' }, accentColor: '#2563EB', accentBg: 'from-blue-950 to-slate-900',
  defaultContent: { title: 'Sample', author: 'Me', subtitle: '', chapters: [{ id: '1', title: 'One', content: 'Text' }] },
  isPublished: false, usageCount: 0, revenuePercentage: 30, tags: ['x'],
}

const drivers: Array<{ name: 'sqlite' | 'postgres'; url?: string }> = [{ name: 'sqlite' }]
if (process.env.TEST_POSTGRES_URL) drivers.push({ name: 'postgres', url: process.env.TEST_POSTGRES_URL })

for (const driver of drivers) {
  describe(`store contract: ${driver.name}`, () => {
    beforeAll(async () => {
      process.env.CUSTOM_DB_DRIVER = driver.name
      if (driver.url) process.env.CUSTOM_DB_URL = driver.url
      await getStore().ping() // runs migrations
    })

    beforeEach(async () => {
      resetRateLimits()
      process.env.CUSTOM_DB_DRIVER = driver.name
      if (driver.name === 'sqlite') {
        for (const t of TABLES) getDb().exec(`DELETE FROM ${t}`)
      } else {
        const pg = await import('pg')
        const client = new pg.default.Client({ connectionString: driver.url })
        await client.connect()
        await client.query(`TRUNCATE ${TABLES.join(', ')} CASCADE`)
        await client.end()
      }
    })

    afterAll(async () => {
      await getStore().close()
      delete process.env.CUSTOM_DB_DRIVER
    })

    it('reports its driver and health', async () => {
      expect(getStore().driver).toBe(driver.name)
      expect((await new Client().call('GET', 'health')).json).toEqual({ ok: true, backend: 'custom' })
    })

    it('signup, duplicate email, login, me, profile update and logout', async () => {
      const { c, uid } = await signup('flow@example.com', 'Flow')
      expect((await signup('other@example.com')).uid).not.toBe(uid)
      const dup = new Client()
      await dup.call('GET', 'csrf')
      expect((await dup.call('POST', 'auth/signup', { email: 'FLOW@example.com', password: 'password123', displayName: 'x' })).status).toBe(409)
      expect((await c.call('PATCH', `users/${uid}`, { bio: 'hi', onboardingCompleted: true, premiumInterest: false })).status).toBe(200)
      const me = (await c.call('GET', 'auth/me')).json
      expect(me.profile).toMatchObject({ uid, displayName: 'Flow', bio: 'hi', onboardingCompleted: true, premiumInterest: false, accountType: 'free', totalEarnings: 0 })
      expect(typeof me.profile.createdAt).toBe('number')
      await c.call('POST', 'auth/logout', {})
      expect((await c.call('GET', 'auth/me')).json.user).toBeNull()
      const login = new Client()
      await login.call('GET', 'csrf')
      expect((await login.call('POST', 'auth/login', { email: 'flow@example.com', password: 'password123' })).status).toBe(200)
      expect((await login.call('POST', 'auth/login', { email: 'flow@example.com', password: 'nope-nope' })).status).toBe(401)
    })

    it('template lifecycle with suggestions applied in one transaction', async () => {
      const a = await signup('creator@example.com', 'Creator')
      const b = await signup('fan@example.com', 'Fan')
      const { id } = (await a.c.call('POST', 'templates', tpl)).json
      expect((await a.c.call('GET', 'templates?mine=1')).json.templates).toHaveLength(1)
      expect((await b.c.call('GET', `templates/${id}`)).status).toBe(404)
      expect((await a.c.call('POST', `templates/${id}/publish`, { revenuePercentage: 30 })).status).toBe(200)
      const listed = (await b.c.call('GET', 'templates?limit=10')).json.templates
      expect(listed.map((t: { id: string }) => t.id)).toEqual([id])
      expect(listed[0]).toMatchObject({ creatorName: 'Creator', defaultContent: { chapters: [{ id: '1', title: 'One', content: 'Text' }] } })
      const { id: sid } = (await b.c.call('POST', `templates/${id}/suggestions`, { title: 'Rename', description: 'please', patch: { name: 'Renamed', fonts: { body: 'Georgia, serif' } } })).json
      expect((await a.c.call('GET', 'suggestions/pending-counts')).json.counts).toEqual({ [id]: 1 })
      expect((await a.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: true })).status).toBe(200)
      expect((await a.c.call('POST', `templates/${id}/suggestions/${sid}/resolve`, { approve: false })).status).toBe(409)
      const after = (await a.c.call('GET', `templates/${id}`)).json
      expect(after).toMatchObject({ name: 'Renamed', version: 2, fonts: { heading: 'Georgia, serif', body: 'Georgia, serif' } })
      expect((await b.c.call('GET', `templates/${id}/suggestions?as=mine`)).json.suggestions[0]).toMatchObject({ status: 'approved' })
      expect((await a.c.call('DELETE', `templates/${id}`)).status).toBe(403)
      await a.c.call('POST', `templates/${id}/unpublish`, {})
      expect((await a.c.call('DELETE', `templates/${id}`)).status).toBe(200)
    })

    it('projects, drafts and unique-user usage under concurrency', async () => {
      const a = await signup('owner@example.com')
      const { id } = (await a.c.call('POST', 'templates', tpl)).json
      await a.c.call('POST', `templates/${id}/publish`, {})
      const users = await Promise.all(Array.from({ length: 8 }, (_, i) => signup(`u${i}@example.com`)))
      // every user starts three projects at the same time: 8 unique users, 24 projects
      await Promise.all(users.flatMap((u) => [1, 2, 3].map((n) => u.c.call('POST', 'projects', { templateId: id, templateSource: 'user', title: `B${n}`, chapters: [] }))))
      expect((await a.c.call('GET', `templates/${id}`)).json.usageCount).toBe(8)
      expect((await a.c.call('GET', `templates/${id}/usage`)).json.usage).toHaveLength(8)
      const mine = (await users[0].c.call('GET', 'projects')).json.projects
      expect(mine).toHaveLength(3)
      const pid = mine[0].id
      expect((await users[0].c.call('PATCH', `projects/${pid}`, { title: 'Changed', chapters: [{ id: 'a', title: 'A', content: 'é ü 章' }] })).status).toBe(200)
      expect((await users[0].c.call('GET', `projects/${pid}`)).json).toMatchObject({ title: 'Changed', chapters: [{ content: 'é ü 章' }] })
      expect((await users[1].c.call('GET', `projects/${pid}`)).status).toBe(404)
      expect((await users[0].c.call('DELETE', `projects/${pid}`)).status).toBe(200)
      await users[0].c.call('PUT', 'drafts/me', { ebook: { title: 'D', author: '', subtitle: '', chapters: [] } })
      expect((await users[0].c.call('GET', 'drafts/me')).json.ebook.title).toBe('D')
      await users[0].c.call('DELETE', 'drafts/me')
      expect((await users[0].c.call('GET', 'drafts/me')).json.ebook).toBeNull()
    })
  })
}

afterAll(() => {
  closeDb()
  fs.rmSync(dir, { recursive: true, force: true })
})
