// Contracts every backend provider (Firebase, custom) implements. The facades in
// lib/auth.ts and lib/firestore.ts keep the original export names and dispatch to
// the active provider, so pages never import a provider directly.
import type { EditableUserFields, Template, TemplateSuggestion, User, UserProject } from '@/lib/types'
import type { EBook } from '@/lib/templates'
import type { RevenueSummary } from './shared'

export type BackendId = 'firebase' | 'custom'

/** Neutral signed-in user, independent of the provider SDK. */
export interface AuthUser {
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
  emailVerified: boolean
}

export interface AuthBackend {
  readonly id: BackendId
  /** Whether Google sign-in exists on this provider (the UI hides the button when false). */
  readonly supportsGoogleSignIn: boolean
  /** Whether a password reset can be completed on this provider (the UI hides the reset link when false). */
  readonly supportsPasswordReset: boolean
  signUp(email: string, password: string, displayName: string): Promise<AuthUser>
  signIn(email: string, password: string): Promise<AuthUser>
  signInWithGoogle(): Promise<AuthUser>
  resetPassword(email: string): Promise<void>
  logOut(): Promise<void>
  getUserProfile(uid: string): Promise<User | null>
  updateUserProfile(uid: string, updates: Partial<EditableUserFields>): Promise<void>
  subscribeToAuthState(callback: (user: AuthUser | null) => void): () => void
}

export type NewTemplateInput = Omit<Template, 'id' | 'createdAt' | 'updatedAt' | 'version'>
export type NewProjectInput = Omit<UserProject, 'id' | 'userId' | 'templateId' | 'createdAt' | 'updatedAt'>

export interface SuggestionInput {
  title: string
  description: string
  changes: string
  patch?: unknown
}

export interface DataBackend {
  readonly id: BackendId
  // Templates
  getPublishedTemplates(limitCount?: number): Promise<Template[]>
  getUserTemplates(userId: string): Promise<Template[]>
  getTemplate(templateId: string): Promise<Template | null>
  createTemplate(userId: string, templateData: NewTemplateInput): Promise<string>
  updateTemplate(templateId: string, updates: Partial<Template>): Promise<void>
  publishTemplate(templateId: string, revenuePercentage: number): Promise<void>
  unpublishTemplate(templateId: string): Promise<void>
  deleteTemplate(templateId: string): Promise<void>
  getTemplatesLibrary(options?: { category?: string; search?: string; limitCount?: number }): Promise<Template[]>
  getUserRevenueSummary(userId: string): Promise<RevenueSummary>
  // Projects
  createUserProject(userId: string, templateId: string, projectData: NewProjectInput): Promise<string>
  getUserProjects(userId: string): Promise<UserProject[]>
  updateUserProject(projectId: string, updates: Partial<UserProject>): Promise<void>
  getUserProject(projectId: string): Promise<UserProject | null>
  deleteUserProject(projectId: string): Promise<void>
  // Drafts
  saveUserDraft(userId: string, ebook: EBook): Promise<void>
  getUserDraft(userId: string): Promise<EBook | null>
  clearUserDraft(userId: string): Promise<void>
  // Suggestions
  createSuggestion(
    template: Pick<Template, 'id' | 'creatorId'>,
    user: { uid: string; displayName?: string | null },
    input: SuggestionInput
  ): Promise<string>
  getTemplateSuggestions(templateId: string, creatorId: string): Promise<TemplateSuggestion[]>
  getMySuggestions(templateId: string, userId: string): Promise<TemplateSuggestion[]>
  getPendingSuggestionCounts(creatorId: string): Promise<Record<string, number>>
  resolveSuggestion(template: Template, suggestion: TemplateSuggestion, approve: boolean): Promise<void>
}
