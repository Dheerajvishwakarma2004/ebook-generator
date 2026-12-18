// SQLite storage for the custom backend, using the built-in node:sqlite module
// (Node 22.5+ / 24). Server only. The schema is migrated on first use.
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

const MIGRATIONS: Array<{ version: number; sql: string }> = [
  {
    version: 1,
    sql: `
    CREATE TABLE users (
      uid TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      bio TEXT,
      premium_interest INTEGER,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      account_type TEXT NOT NULL DEFAULT 'free',
      tier TEXT NOT NULL DEFAULT 'standard',
      total_earnings REAL NOT NULL DEFAULT 0,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX idx_sessions_user ON sessions(user_id);
    CREATE TABLE password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE templates (
      id TEXT PRIMARY KEY,
      creator_id TEXT NOT NULL REFERENCES users(uid),
      is_published INTEGER NOT NULL DEFAULT 0,
      usage_count INTEGER NOT NULL DEFAULT 0,
      revenue_percentage REAL NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX idx_templates_creator ON templates(creator_id);
    CREATE INDEX idx_templates_published ON templates(is_published, usage_count DESC);
    CREATE TABLE template_usage (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      creator_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      ebook_title TEXT NOT NULL,
      used_at INTEGER NOT NULL
    );
    CREATE INDEX idx_usage_template ON template_usage(template_id);
    CREATE TABLE user_projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
      template_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX idx_projects_user ON user_projects(user_id);
    CREATE TABLE user_drafts (
      user_id TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
      ebook TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE suggestions (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
      suggested_by TEXT NOT NULL,
      suggested_by_name TEXT,
      creator_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      changes TEXT NOT NULL,
      patch TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      resolved_at INTEGER
    );
    CREATE INDEX idx_suggestions_template ON suggestions(template_id);
    CREATE INDEX idx_suggestions_creator ON suggestions(creator_id);
    `,
  },
]

const handles = new Map<string, DatabaseSync>()

export function getDbPath(): string {
  return process.env.CUSTOM_DB_PATH || path.join(process.cwd(), '.data', 'ebook.db')
}

function migrate(db: DatabaseSync) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)')
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number | null }
  const current = row.v ?? 0
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(m.sql)
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(m.version, Date.now())
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
}

/** Open (and migrate on first use) the database at CUSTOM_DB_PATH. */
export function getDb(): DatabaseSync {
  const file = getDbPath()
  const existing = handles.get(file)
  if (existing) return existing
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  migrate(db)
  handles.set(file, db)
  return db
}

export function closeDb() {
  for (const db of handles.values()) db.close()
  handles.clear()
}

/** Run fn inside one IMMEDIATE transaction (atomic, serialised writes). */
export function transaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn(db)
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
