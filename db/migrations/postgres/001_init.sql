-- PostgreSQL schema for the custom backend (CUSTOM_DB_DRIVER=postgres).
-- Applied automatically on first connection by lib/server/store/postgres.ts,
-- or by hand: psql "$CUSTOM_DB_URL" -f db/migrations/postgres/001_init.sql
-- Timestamps are milliseconds since the Unix epoch (BIGINT), matching the SQLite schema
-- and the Firestore documents. JSON documents use JSONB.

CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  photo_url TEXT NOT NULL DEFAULT '',
  bio TEXT,
  premium_interest BOOLEAN,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  account_type TEXT NOT NULL DEFAULT 'free' CHECK (account_type IN ('free', 'premium')),
  tier TEXT NOT NULL DEFAULT 'standard',
  total_earnings NUMERIC(12, 2) NOT NULL DEFAULT 0,
  password_hash TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(uid),
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  revenue_percentage REAL NOT NULL DEFAULT 0 CHECK (revenue_percentage >= 0 AND revenue_percentage <= 70),
  version INTEGER NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  data JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_templates_creator ON templates(creator_id);
CREATE INDEX IF NOT EXISTS idx_templates_published ON templates(is_published, usage_count DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS template_usage (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  ebook_title TEXT NOT NULL,
  used_at BIGINT NOT NULL,
  -- usage counts unique users per template
  UNIQUE (template_id, user_id)
);

CREATE TABLE IF NOT EXISTS user_projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  template_id TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  data JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON user_projects(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS user_drafts (
  user_id TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  ebook JSONB NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  suggested_by TEXT NOT NULL,
  suggested_by_name TEXT,
  creator_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  changes TEXT NOT NULL,
  patch JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at BIGINT NOT NULL,
  resolved_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_suggestions_template ON suggestions(template_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_suggestions_creator ON suggestions(creator_id, status);
