// PostgreSQL adapter (CUSTOM_DB_DRIVER=postgres, connection string in CUSTOM_DB_URL).
// Server only. Uses the `pg` package, loaded lazily so the SQLite build never needs it.
// Migrations in db/migrations/postgres/*.sql are applied once, in file name order, under
// an advisory lock so several app instances can start at the same time.
import fs from 'node:fs'
import path from 'node:path'
import type { Pool, PoolClient } from 'pg'
import type {
  Json,
  ProjectRecord,
  Store,
  StoreOps,
  SuggestionRecord,
  SuggestionStatus,
  TemplateRecord,
  UsageRecord,
  UserRecord,
} from './types'

type Row = Record<string, unknown>
interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Row[]; rowCount: number | null }>
}

const MIGRATION_LOCK = 72_431_901 // arbitrary constant for pg_advisory_xact_lock

const n = (v: unknown) => Number(v)
const json = (v: unknown): Json => (typeof v === 'string' ? (JSON.parse(v) as Json) : (v as Json))

function toUser(r: Row): UserRecord {
  return {
    uid: r.uid as string,
    email: r.email as string,
    displayName: r.display_name as string,
    photoUrl: (r.photo_url as string) ?? '',
    bio: (r.bio as string | null) ?? null,
    premiumInterest: r.premium_interest == null ? null : Boolean(r.premium_interest),
    onboardingCompleted: Boolean(r.onboarding_completed),
    accountType: r.account_type as string,
    tier: r.tier as string,
    totalEarnings: n(r.total_earnings),
    passwordHash: r.password_hash as string,
    createdAt: n(r.created_at),
    updatedAt: n(r.updated_at),
  }
}

function toTemplate(r: Row): TemplateRecord {
  return {
    id: r.id as string,
    creatorId: r.creator_id as string,
    isPublished: Boolean(r.is_published),
    usageCount: n(r.usage_count),
    revenuePercentage: n(r.revenue_percentage),
    version: n(r.version),
    createdAt: n(r.created_at),
    updatedAt: n(r.updated_at),
    data: json(r.data),
  }
}

function toProject(r: Row): ProjectRecord {
  return {
    id: r.id as string,
    userId: r.user_id as string,
    templateId: r.template_id as string,
    createdAt: n(r.created_at),
    updatedAt: n(r.updated_at),
    data: json(r.data),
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
    usedAt: n(r.used_at),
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
    patch: r.patch == null ? null : json(r.patch),
    status: r.status as SuggestionStatus,
    createdAt: n(r.created_at),
    resolvedAt: r.resolved_at == null ? null : n(r.resolved_at),
  }
}

const USER_COLUMNS: Record<string, string> = {
  displayName: 'display_name',
  photoUrl: 'photo_url',
  bio: 'bio',
  premiumInterest: 'premium_interest',
  onboardingCompleted: 'onboarding_completed',
  passwordHash: 'password_hash',
  updatedAt: 'updated_at',
}

function makeOps(db: Queryable, inTx: boolean): StoreOps {
  const one = async (sql: string, ...v: unknown[]) => (await db.query(sql, v)).rows[0]
  const all = async (sql: string, ...v: unknown[]) => (await db.query(sql, v)).rows
  const lock = (opts?: { lock?: boolean }) => (inTx && opts?.lock ? ' FOR UPDATE' : '')

  return {
    async getUser(uid) {
      const r = await one('SELECT * FROM users WHERE uid = $1', uid)
      return r ? toUser(r) : null
    },
    async getUserByEmail(email) {
      const r = await one('SELECT * FROM users WHERE email = $1', email)
      return r ? toUser(r) : null
    },
    async insertUser(u) {
      const res = await db.query(
        `INSERT INTO users (uid, email, display_name, photo_url, bio, premium_interest, onboarding_completed, account_type, tier,
           total_earnings, password_hash, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) ON CONFLICT (email) DO NOTHING`,
        [u.uid, u.email, u.displayName, u.photoUrl, u.bio, u.premiumInterest, u.onboardingCompleted, u.accountType, u.tier,
          u.totalEarnings, u.passwordHash, u.createdAt, u.updatedAt]
      )
      return res.rowCount ? 'ok' : 'duplicate-email'
    },
    async updateUser(uid, fields) {
      const sets: string[] = []
      const values: unknown[] = []
      for (const [key, value] of Object.entries(fields)) {
        const column = USER_COLUMNS[key]
        if (!column || value === undefined) continue // column names come from the fixed map above
        values.push(value)
        sets.push(`${column} = $${values.length}`)
      }
      if (!sets.length) return
      values.push(uid)
      await db.query(`UPDATE users SET ${sets.join(', ')} WHERE uid = $${values.length}`, values)
    },

    async findSession(tokenHash) {
      const r = await one(
        `SELECT s.expires_at, u.uid, u.email, u.display_name, u.account_type
         FROM sessions s JOIN users u ON u.uid = s.user_id WHERE s.token_hash = $1`,
        tokenHash
      )
      if (!r) return null
      return {
        expiresAt: n(r.expires_at),
        user: { uid: r.uid as string, email: r.email as string, displayName: r.display_name as string, accountType: r.account_type as string },
      }
    },
    async insertSession(tokenHash, userId, createdAt, expiresAt) {
      await db.query('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)', [tokenHash, userId, createdAt, expiresAt])
    },
    async deleteSession(tokenHash) {
      await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash])
    },
    async deleteExpiredSessions(now) {
      await db.query('DELETE FROM sessions WHERE expires_at <= $1', [now])
    },
    async deleteUserSessions(userId, exceptTokenHash) {
      if (exceptTokenHash) await db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, exceptTokenHash])
      else await db.query('DELETE FROM sessions WHERE user_id = $1', [userId])
    },

    async getTemplate(id, opts) {
      const r = await one(`SELECT * FROM templates WHERE id = $1${lock(opts)}`, id)
      return r ? toTemplate(r) : null
    },
    async listTemplatesByCreator(creatorId) {
      return (await all('SELECT * FROM templates WHERE creator_id = $1 ORDER BY created_at DESC', creatorId)).map(toTemplate)
    },
    async listPublishedTemplates(limit) {
      return (await all('SELECT * FROM templates WHERE is_published = TRUE ORDER BY usage_count DESC, created_at DESC LIMIT $1', limit)).map(toTemplate)
    },
    async insertTemplate(t) {
      await db.query(
        `INSERT INTO templates (id, creator_id, is_published, usage_count, revenue_percentage, version, created_at, updated_at, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [t.id, t.creatorId, t.isPublished, t.usageCount, t.revenuePercentage, t.version, t.createdAt, t.updatedAt, JSON.stringify(t.data)]
      )
    },
    async updateTemplate(id, f) {
      await db.query(
        'UPDATE templates SET is_published = $1, revenue_percentage = $2, version = $3, updated_at = $4, data = $5 WHERE id = $6',
        [f.isPublished, f.revenuePercentage, f.version, f.updatedAt, JSON.stringify(f.data), id]
      )
    },
    async deleteTemplate(id) {
      await db.query('DELETE FROM templates WHERE id = $1', [id])
    },
    async incrementTemplateUsage(id) {
      await db.query('UPDATE templates SET usage_count = usage_count + 1 WHERE id = $1', [id])
    },

    async insertUsageIfFirst(u) {
      const res = await db.query(
        `INSERT INTO template_usage (id, template_id, user_id, creator_id, project_id, ebook_title, used_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
        [u.id, u.templateId, u.userId, u.creatorId, u.projectId, u.ebookTitle, u.usedAt]
      )
      return (res.rowCount ?? 0) > 0
    },
    async listUsage(templateId, viewerId) {
      return (
        await all('SELECT * FROM template_usage WHERE template_id = $1 AND (creator_id = $2 OR user_id = $2) ORDER BY used_at DESC', templateId, viewerId)
      ).map(toUsage)
    },

    async getProject(id) {
      const r = await one('SELECT * FROM user_projects WHERE id = $1', id)
      return r ? toProject(r) : null
    },
    async listProjects(userId) {
      return (await all('SELECT * FROM user_projects WHERE user_id = $1 ORDER BY updated_at DESC', userId)).map(toProject)
    },
    async countProjects(userId) {
      return n((await one('SELECT COUNT(*) AS n FROM user_projects WHERE user_id = $1', userId))?.n ?? 0)
    },
    async insertProject(p) {
      await db.query(
        'INSERT INTO user_projects (id, user_id, template_id, created_at, updated_at, data) VALUES ($1, $2, $3, $4, $5, $6)',
        [p.id, p.userId, p.templateId, p.createdAt, p.updatedAt, JSON.stringify(p.data)]
      )
    },
    async updateProject(id, f) {
      await db.query('UPDATE user_projects SET template_id = $1, updated_at = $2, data = $3 WHERE id = $4', [f.templateId, f.updatedAt, JSON.stringify(f.data), id])
    },
    async deleteProject(id) {
      await db.query('DELETE FROM user_projects WHERE id = $1', [id])
    },

    async getDraft(userId) {
      const r = await one('SELECT ebook FROM user_drafts WHERE user_id = $1', userId)
      return r ? json(r.ebook) : null
    },
    async upsertDraft(userId, ebook, updatedAt) {
      await db.query(
        `INSERT INTO user_drafts (user_id, ebook, updated_at) VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET ebook = EXCLUDED.ebook, updated_at = EXCLUDED.updated_at`,
        [userId, JSON.stringify(ebook), updatedAt]
      )
    },
    async deleteDraft(userId) {
      await db.query('DELETE FROM user_drafts WHERE user_id = $1', [userId])
    },

    async pendingSuggestionCounts(creatorId) {
      const counts: Record<string, number> = {}
      for (const r of await all("SELECT template_id, COUNT(*) AS n FROM suggestions WHERE creator_id = $1 AND status = 'pending' GROUP BY template_id", creatorId)) {
        counts[r.template_id as string] = n(r.n)
      }
      return counts
    },
    async listSuggestions(templateId, by, userId) {
      const sql =
        by === 'creator'
          ? 'SELECT * FROM suggestions WHERE template_id = $1 AND creator_id = $2 ORDER BY created_at DESC'
          : 'SELECT * FROM suggestions WHERE template_id = $1 AND suggested_by = $2 ORDER BY created_at DESC'
      return (await all(sql, templateId, userId)).map(toSuggestion)
    },
    async countPendingSuggestionsBy(templateId, userId) {
      return n((await one("SELECT COUNT(*) AS n FROM suggestions WHERE template_id = $1 AND suggested_by = $2 AND status = 'pending'", templateId, userId))?.n ?? 0)
    },
    async insertSuggestion(s) {
      await db.query(
        `INSERT INTO suggestions (id, template_id, suggested_by, suggested_by_name, creator_id, title, description, changes, patch, status, created_at, resolved_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [s.id, s.templateId, s.suggestedBy, s.suggestedByName, s.creatorId, s.title, s.description, s.changes,
          s.patch ? JSON.stringify(s.patch) : null, s.status, s.createdAt, s.resolvedAt]
      )
    },
    async getSuggestion(id, templateId, opts) {
      const r = await one(`SELECT * FROM suggestions WHERE id = $1 AND template_id = $2${lock(opts)}`, id, templateId)
      return r ? toSuggestion(r) : null
    },
    async setSuggestionStatus(id, status, resolvedAt) {
      await db.query('UPDATE suggestions SET status = $1, resolved_at = $2 WHERE id = $3', [status, resolvedAt, id])
    },
    async deleteSuggestion(id) {
      await db.query('DELETE FROM suggestions WHERE id = $1', [id])
    },
  }
}

export function migrationsDir(): string {
  return process.env.CUSTOM_DB_MIGRATIONS_DIR || path.join(process.cwd(), 'db', 'migrations', 'postgres')
}

async function migrate(pool: Pool) {
  const files = fs
    .readdirSync(migrationsDir())
    .filter((f) => /^\d+_[\w-]+\.sql$/.test(f))
    .sort()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK])
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at BIGINT NOT NULL)')
    const done = new Set((await client.query('SELECT version FROM schema_migrations')).rows.map((r) => Number(r.version)))
    for (const file of files) {
      const version = Number(file.split('_')[0])
      if (done.has(version)) continue
      await client.query(fs.readFileSync(path.join(migrationsDir(), file), 'utf8'))
      await client.query('INSERT INTO schema_migrations (version, name, applied_at) VALUES ($1, $2, $3)', [version, file, Date.now()])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

let poolPromise: Promise<Pool> | null = null

async function getPool(): Promise<Pool> {
  poolPromise ??= (async () => {
    const url = process.env.CUSTOM_DB_URL
    if (!url) throw new Error('CUSTOM_DB_URL is required when CUSTOM_DB_DRIVER=postgres')
    const pg = await import('pg')
    const Pool = pg.default?.Pool ?? pg.Pool
    const types = pg.default?.types ?? pg.types
    const pool = new Pool({
      connectionString: url,
      max: Number(process.env.CUSTOM_DB_POOL_MAX) || 10,
      // BIGINT (20) and NUMERIC (1700) as numbers: timestamps and counts fit in a double
      types: {
        getTypeParser: ((oid: number, format?: 'text' | 'binary') =>
          oid === 20 || oid === 1700 ? (v: string) => Number(v) : types.getTypeParser(oid, format)) as typeof types.getTypeParser,
      },
    })
    pool.on('error', (err) => console.error('[custom-backend] postgres pool error:', err.message))
    await migrate(pool)
    return pool
  })().catch((error) => {
    poolPromise = null
    throw error
  })
  return poolPromise
}

const lazyOps = makeOps(
  {
    async query(text, values) {
      const pool = await getPool()
      const res = await pool.query(text, values)
      return { rows: res.rows as Row[], rowCount: res.rowCount }
    },
  },
  false
)

export const postgresStore: Store = {
  driver: 'postgres',
  ...lazyOps,
  async ping() {
    await (await getPool()).query('SELECT 1')
  },
  async transaction<T>(fn: (tx: StoreOps) => Promise<T>): Promise<T> {
    const client: PoolClient = await (await getPool()).connect()
    try {
      await client.query('BEGIN')
      const tx = makeOps(
        {
          async query(text, values) {
            const res = await client.query(text, values)
            return { rows: res.rows as Row[], rowCount: res.rowCount }
          },
        },
        true
      )
      const result = await fn(tx)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  },
  async close() {
    if (!poolPromise) return
    const pool = await poolPromise.catch(() => null)
    poolPromise = null
    await pool?.end()
  },
}
