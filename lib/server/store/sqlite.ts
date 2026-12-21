// SQLite adapter (node:sqlite, built into Node 22.5+). Server only. Default driver.
// node:sqlite is synchronous, so each method finishes before it returns; the async
// signatures exist to share the Store contract with the PostgreSQL adapter.
import type { SQLInputValue, SQLOutputValue } from 'node:sqlite'
import { closeDb, getDb } from '../db'
import type {
  Json,
  ProjectRecord,
  SessionRecord,
  Store,
  StoreOps,
  SuggestionRecord,
  SuggestionStatus,
  TemplateRecord,
  UsageRecord,
  UserRecord,
} from './types'

type Row = Record<string, SQLOutputValue>

const parse = (v: SQLOutputValue): Json => JSON.parse(v as string) as Json
const num = (v: SQLOutputValue) => Number(v)

function toUser(r: Row): UserRecord {
  return {
    uid: r.uid as string,
    email: r.email as string,
    displayName: r.display_name as string,
    photoUrl: (r.photo_url as string) ?? '',
    bio: (r.bio as string | null) ?? null,
    premiumInterest: r.premium_interest == null ? null : !!r.premium_interest,
    onboardingCompleted: !!r.onboarding_completed,
    accountType: r.account_type as string,
    tier: r.tier as string,
    totalEarnings: num(r.total_earnings),
    passwordHash: r.password_hash as string,
    createdAt: num(r.created_at),
    updatedAt: num(r.updated_at),
  }
}

function toTemplate(r: Row): TemplateRecord {
  return {
    id: r.id as string,
    creatorId: r.creator_id as string,
    isPublished: !!r.is_published,
    usageCount: num(r.usage_count),
    revenuePercentage: num(r.revenue_percentage),
    version: num(r.version),
    createdAt: num(r.created_at),
    updatedAt: num(r.updated_at),
    data: parse(r.data),
  }
}

function toProject(r: Row): ProjectRecord {
  return {
    id: r.id as string,
    userId: r.user_id as string,
    templateId: r.template_id as string,
    createdAt: num(r.created_at),
    updatedAt: num(r.updated_at),
    data: parse(r.data),
  }
}

function toUsage(r: Row): UsageRecord {
  return {
    id: r.id as string,
    templateId: r.template_id as string,
    userId: r.user_id as string,
    creatorId: r.creator_id as string,
    projectId: r.project_id as string,
    ebookTitle: r.ebook_title as string,
    usedAt: num(r.used_at),
  }
}

function toSuggestion(r: Row): SuggestionRecord {
  return {
    id: r.id as string,
    templateId: r.template_id as string,
    suggestedBy: r.suggested_by as string,
    suggestedByName: (r.suggested_by_name as string | null) ?? null,
    creatorId: r.creator_id as string,
    title: r.title as string,
    description: r.description as string,
    changes: r.changes as string,
    patch: r.patch ? parse(r.patch) : null,
    status: r.status as SuggestionStatus,
    createdAt: num(r.created_at),
    resolvedAt: r.resolved_at == null ? null : num(r.resolved_at),
  }
}

const one = (sql: string, ...args: SQLInputValue[]) => getDb().prepare(sql).get(...args) as Row | undefined
const all = (sql: string, ...args: SQLInputValue[]) => getDb().prepare(sql).all(...args) as Row[]
const run = (sql: string, ...args: SQLInputValue[]) => getDb().prepare(sql).run(...args)

const USER_COLUMNS: Record<string, string> = {
  displayName: 'display_name',
  photoUrl: 'photo_url',
  bio: 'bio',
  premiumInterest: 'premium_interest',
  onboardingCompleted: 'onboarding_completed',
  passwordHash: 'password_hash',
  updatedAt: 'updated_at',
}

const ops: StoreOps = {
  async getUser(uid) {
    const r = one('SELECT * FROM users WHERE uid = ?', uid)
    return r ? toUser(r) : null
  },
  async getUserByEmail(email) {
    const r = one('SELECT * FROM users WHERE email = ?', email)
    return r ? toUser(r) : null
  },
  async insertUser(u) {
    try {
      run(
        `INSERT INTO users (uid, email, display_name, photo_url, bio, premium_interest, onboarding_completed, account_type, tier,
           total_earnings, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        u.uid, u.email, u.displayName, u.photoUrl, u.bio, u.premiumInterest == null ? null : u.premiumInterest ? 1 : 0,
        u.onboardingCompleted ? 1 : 0, u.accountType, u.tier, u.totalEarnings, u.passwordHash, u.createdAt, u.updatedAt
      )
      return 'ok'
    } catch (error) {
      if (error instanceof Error && /UNIQUE constraint failed: users\.email/i.test(error.message)) return 'duplicate-email'
      throw error
    }
  },
  async updateUser(uid, fields) {
    const sets: string[] = []
    const values: SQLInputValue[] = []
    for (const [key, value] of Object.entries(fields)) {
      const column = USER_COLUMNS[key]
      if (!column || value === undefined) continue // column names come from the fixed map above
      sets.push(`${column} = ?`)
      values.push(typeof value === 'boolean' ? (value ? 1 : 0) : (value as SQLInputValue))
    }
    if (sets.length) run(`UPDATE users SET ${sets.join(', ')} WHERE uid = ?`, ...values, uid)
  },

  async findSession(tokenHash) {
    const r = one(
      `SELECT s.expires_at, u.uid, u.email, u.display_name, u.account_type
       FROM sessions s JOIN users u ON u.uid = s.user_id WHERE s.token_hash = ?`,
      tokenHash
    )
    if (!r) return null
    const s: SessionRecord = {
      expiresAt: num(r.expires_at),
      user: { uid: r.uid as string, email: r.email as string, displayName: r.display_name as string, accountType: r.account_type as string },
    }
    return s
  },
  async insertSession(tokenHash, userId, createdAt, expiresAt) {
    run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', tokenHash, userId, createdAt, expiresAt)
  },
  async deleteSession(tokenHash) {
    run('DELETE FROM sessions WHERE token_hash = ?', tokenHash)
  },
  async deleteExpiredSessions(now) {
    run('DELETE FROM sessions WHERE expires_at <= ?', now)
  },
  async deleteUserSessions(userId, exceptTokenHash) {
    if (exceptTokenHash) run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', userId, exceptTokenHash)
    else run('DELETE FROM sessions WHERE user_id = ?', userId)
  },

  async getTemplate(id) {
    // SQLite transactions here are BEGIN IMMEDIATE (one writer at a time), so a plain
    // read inside one is already protected against concurrent writers.
    const r = one('SELECT * FROM templates WHERE id = ?', id)
    return r ? toTemplate(r) : null
  },
  async listTemplatesByCreator(creatorId) {
    return all('SELECT * FROM templates WHERE creator_id = ? ORDER BY created_at DESC', creatorId).map(toTemplate)
  },
  async listPublishedTemplates(limit) {
    return all('SELECT * FROM templates WHERE is_published = 1 ORDER BY usage_count DESC, created_at DESC LIMIT ?', limit).map(toTemplate)
  },
  async insertTemplate(t) {
    run(
      `INSERT INTO templates (id, creator_id, is_published, usage_count, revenue_percentage, version, created_at, updated_at, data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      t.id, t.creatorId, t.isPublished ? 1 : 0, t.usageCount, t.revenuePercentage, t.version, t.createdAt, t.updatedAt, JSON.stringify(t.data)
    )
  },
  async updateTemplate(id, f) {
    run(
      'UPDATE templates SET is_published = ?, revenue_percentage = ?, version = ?, updated_at = ?, data = ? WHERE id = ?',
      f.isPublished ? 1 : 0, f.revenuePercentage, f.version, f.updatedAt, JSON.stringify(f.data), id
    )
  },
  async deleteTemplate(id) {
    run('DELETE FROM templates WHERE id = ?', id)
  },
  async incrementTemplateUsage(id) {
    run('UPDATE templates SET usage_count = usage_count + 1 WHERE id = ?', id)
  },

  async insertUsageIfFirst(u) {
    const res = run(
      `INSERT INTO template_usage (id, template_id, user_id, creator_id, project_id, ebook_title, used_at)
       SELECT ?, ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM template_usage WHERE template_id = ? AND user_id = ?)
       ON CONFLICT(id) DO NOTHING`,
      u.id, u.templateId, u.userId, u.creatorId, u.projectId, u.ebookTitle, u.usedAt, u.templateId, u.userId
    )
    return Number(res.changes) > 0
  },
  async listUsage(templateId, viewerId) {
    return all(
      'SELECT * FROM template_usage WHERE template_id = ? AND (creator_id = ? OR user_id = ?) ORDER BY used_at DESC',
      templateId, viewerId, viewerId
    ).map(toUsage)
  },

  async getProject(id) {
    const r = one('SELECT * FROM user_projects WHERE id = ?', id)
    return r ? toProject(r) : null
  },
  async listProjects(userId) {
    return all('SELECT * FROM user_projects WHERE user_id = ? ORDER BY updated_at DESC', userId).map(toProject)
  },
  async countProjects(userId) {
    return num((one('SELECT COUNT(*) AS n FROM user_projects WHERE user_id = ?', userId) as Row).n)
  },
  async insertProject(p) {
    run(
      'INSERT INTO user_projects (id, user_id, template_id, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?, ?)',
      p.id, p.userId, p.templateId, p.createdAt, p.updatedAt, JSON.stringify(p.data)
    )
  },
  async updateProject(id, f) {
    run('UPDATE user_projects SET template_id = ?, updated_at = ?, data = ? WHERE id = ?', f.templateId, f.updatedAt, JSON.stringify(f.data), id)
  },
  async deleteProject(id) {
    run('DELETE FROM user_projects WHERE id = ?', id)
  },

  async getDraft(userId) {
    const r = one('SELECT ebook FROM user_drafts WHERE user_id = ?', userId)
    return r ? parse(r.ebook) : null
  },
  async upsertDraft(userId, ebook, updatedAt) {
    run(
      `INSERT INTO user_drafts (user_id, ebook, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET ebook = excluded.ebook, updated_at = excluded.updated_at`,
      userId, JSON.stringify(ebook), updatedAt
    )
  },
  async deleteDraft(userId) {
    run('DELETE FROM user_drafts WHERE user_id = ?', userId)
  },

  async pendingSuggestionCounts(creatorId) {
    const counts: Record<string, number> = {}
    for (const r of all("SELECT template_id, COUNT(*) AS n FROM suggestions WHERE creator_id = ? AND status = 'pending' GROUP BY template_id", creatorId)) {
      counts[r.template_id as string] = num(r.n)
    }
    return counts
  },
  async listSuggestions(templateId, by, userId) {
    // Two fixed statements: the column name is never built from input
    const sql =
      by === 'creator'
        ? 'SELECT * FROM suggestions WHERE template_id = ? AND creator_id = ? ORDER BY created_at DESC'
        : 'SELECT * FROM suggestions WHERE template_id = ? AND suggested_by = ? ORDER BY created_at DESC'
    return all(sql, templateId, userId).map(toSuggestion)
  },
  async countPendingSuggestionsBy(templateId, userId) {
    return num((one("SELECT COUNT(*) AS n FROM suggestions WHERE template_id = ? AND suggested_by = ? AND status = 'pending'", templateId, userId) as Row).n)
  },
  async insertSuggestion(s) {
    run(
      `INSERT INTO suggestions (id, template_id, suggested_by, suggested_by_name, creator_id, title, description, changes, patch, status, created_at, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      s.id, s.templateId, s.suggestedBy, s.suggestedByName, s.creatorId, s.title, s.description, s.changes,
      s.patch ? JSON.stringify(s.patch) : null, s.status, s.createdAt, s.resolvedAt
    )
  },
  async getSuggestion(id, templateId) {
    const r = one('SELECT * FROM suggestions WHERE id = ? AND template_id = ?', id, templateId)
    return r ? toSuggestion(r) : null
  },
  async setSuggestionStatus(id, status, resolvedAt) {
    run('UPDATE suggestions SET status = ?, resolved_at = ? WHERE id = ?', status, resolvedAt, id)
  },
  async deleteSuggestion(id) {
    run('DELETE FROM suggestions WHERE id = ?', id)
  },
}

// Transactions are serialised with a promise chain so two requests can never interleave
// statements inside one BEGIN ... COMMIT, even if a callback awaits real I/O.
let queue: Promise<unknown> = Promise.resolve()

export const sqliteStore: Store = {
  driver: 'sqlite',
  ...ops,
  async ping() {
    getDb().prepare('SELECT 1').get()
  },
  transaction<T>(fn: (tx: StoreOps) => Promise<T>): Promise<T> {
    const next = queue.then(async () => {
      const db = getDb()
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = await fn(ops)
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    })
    queue = next.catch(() => undefined)
    return next
  },
  async close() {
    closeDb()
  },
}
