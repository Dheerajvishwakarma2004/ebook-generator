// Data-access contract for the custom backend. lib/server/api.ts only talks to this
// interface; each database is one adapter (sqlite.ts, postgres.ts). Server only.
//
// Rules every adapter must follow:
// - Parameterised queries only. No user input is ever concatenated into SQL.
// - transaction() runs fn atomically. Reads made with { lock: true } inside a
//   transaction must block concurrent writers of the same row until commit.
// - JSON columns are returned parsed (objects), timestamps as numbers (ms since epoch).

export type Json = Record<string, unknown>

export interface UserRecord {
  uid: string
  email: string
  displayName: string
  photoUrl: string
  bio: string | null
  premiumInterest: boolean | null
  onboardingCompleted: boolean
  accountType: string
  tier: string
  totalEarnings: number
  passwordHash: string
  createdAt: number
  updatedAt: number
}

export type UserUpdate = Partial<
  Pick<UserRecord, 'displayName' | 'photoUrl' | 'bio' | 'premiumInterest' | 'onboardingCompleted' | 'passwordHash' | 'updatedAt'>
>

export interface SessionRecord {
  expiresAt: number
  user: { uid: string; email: string; displayName: string; accountType: string }
}

export interface TemplateRecord {
  id: string
  creatorId: string
  isPublished: boolean
  usageCount: number
  revenuePercentage: number
  version: number
  createdAt: number
  updatedAt: number
  data: Json
}

export type TemplateUpdate = Pick<TemplateRecord, 'isPublished' | 'revenuePercentage' | 'version' | 'updatedAt' | 'data'>

export interface ProjectRecord {
  id: string
  userId: string
  templateId: string
  createdAt: number
  updatedAt: number
  data: Json
}

export interface UsageRecord {
  id: string
  templateId: string
  userId: string
  creatorId: string
  projectId: string
  ebookTitle: string
  usedAt: number
}

export type SuggestionStatus = 'pending' | 'approved' | 'rejected'

export interface SuggestionRecord {
  id: string
  templateId: string
  suggestedBy: string
  suggestedByName: string | null
  creatorId: string
  title: string
  description: string
  changes: string
  patch: Json | null
  status: SuggestionStatus
  createdAt: number
  resolvedAt: number | null
}

export interface StoreOps {
  // Users
  getUser(uid: string): Promise<UserRecord | null>
  getUserByEmail(email: string): Promise<UserRecord | null>
  /** Returns 'duplicate-email' instead of throwing when the email is taken. */
  insertUser(user: UserRecord): Promise<'ok' | 'duplicate-email'>
  updateUser(uid: string, fields: UserUpdate): Promise<void>

  // Sessions (only the SHA-256 of the token is stored)
  findSession(tokenHash: string): Promise<SessionRecord | null>
  insertSession(tokenHash: string, userId: string, createdAt: number, expiresAt: number): Promise<void>
  deleteSession(tokenHash: string): Promise<void>
  deleteExpiredSessions(now: number): Promise<void>
  deleteUserSessions(userId: string, exceptTokenHash?: string): Promise<void>

  // Templates
  getTemplate(id: string, opts?: { lock?: boolean }): Promise<TemplateRecord | null>
  listTemplatesByCreator(creatorId: string): Promise<TemplateRecord[]>
  listPublishedTemplates(limit: number): Promise<TemplateRecord[]>
  insertTemplate(template: TemplateRecord): Promise<void>
  updateTemplate(id: string, fields: TemplateUpdate): Promise<void>
  deleteTemplate(id: string): Promise<void>
  incrementTemplateUsage(id: string): Promise<void>

  // Usage logs. insertUsageIfFirst stores the log only when this user has no log for
  // the template yet and reports whether it did (usage counts unique users).
  insertUsageIfFirst(usage: UsageRecord): Promise<boolean>
  listUsage(templateId: string, viewerId: string): Promise<UsageRecord[]>

  // Projects
  getProject(id: string): Promise<ProjectRecord | null>
  listProjects(userId: string): Promise<ProjectRecord[]>
  countProjects(userId: string): Promise<number>
  insertProject(project: ProjectRecord): Promise<void>
  updateProject(id: string, fields: Pick<ProjectRecord, 'templateId' | 'updatedAt' | 'data'>): Promise<void>
  deleteProject(id: string): Promise<void>

  // Drafts (one per user)
  getDraft(userId: string): Promise<Json | null>
  upsertDraft(userId: string, ebook: Json, updatedAt: number): Promise<void>
  deleteDraft(userId: string): Promise<void>

  // Suggestions
  pendingSuggestionCounts(creatorId: string): Promise<Record<string, number>>
  listSuggestions(templateId: string, by: 'creator' | 'suggester', userId: string): Promise<SuggestionRecord[]>
  countPendingSuggestionsBy(templateId: string, userId: string): Promise<number>
  insertSuggestion(suggestion: SuggestionRecord): Promise<void>
  getSuggestion(id: string, templateId: string, opts?: { lock?: boolean }): Promise<SuggestionRecord | null>
  setSuggestionStatus(id: string, status: SuggestionStatus, resolvedAt: number): Promise<void>
  deleteSuggestion(id: string): Promise<void>
}

export interface Store extends StoreOps {
  readonly driver: 'sqlite' | 'postgres'
  ping(): Promise<void>
  transaction<T>(fn: (tx: StoreOps) => Promise<T>): Promise<T>
  close(): Promise<void>
}
