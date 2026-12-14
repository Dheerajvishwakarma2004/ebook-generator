import {
  collection,
  query,
  where,
  getDocs,
  doc,
  setDoc,
  updateDoc,
  getDoc,
  addDoc,
  deleteDoc,
  writeBatch,
  increment,
  serverTimestamp,
  orderBy,
  limit,
  collectionGroup,
} from 'firebase/firestore'
import { db } from './firebase'
import type { Template, TemplateSuggestion, TemplateUsage, UserProject } from './types'
import { sanitizePatch, isEmptyPatch } from './suggestion-patch'
import { estimateEarnings, MAX_REVENUE_SHARE } from './revenue'
import type { EBook } from './templates'

// ===== TEMPLATE OPERATIONS =====

// Get all published templates
export async function getPublishedTemplates(limitCount = 50) {
  try {
    const q = query(
      collection(db, 'templates'),
      where('isPublished', '==', true),
      orderBy('usageCount', 'desc'),
      limit(limitCount)
    )
    const snapshot = await getDocs(q)
    return snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id } as Template))
  } catch (error) {
    console.error('Get published templates error:', error)
    return []
  }
}

// Get user's templates
export async function getUserTemplates(userId: string) {
  try {
    const q = query(collection(db, 'templates'), where('creatorId', '==', userId))
    const snapshot = await getDocs(q)
    return snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id } as Template))
  } catch (error) {
    console.error('Get user templates error:', error)
    return []
  }
}

// Get template by ID
export async function getTemplate(templateId: string): Promise<Template | null> {
  try {
    const docSnapshot = await getDoc(doc(db, 'templates', templateId))
    return docSnapshot.exists() ? ({ ...docSnapshot.data(), id: docSnapshot.id } as Template) : null
  } catch (error) {
    console.error('Get template error:', error)
    return null
  }
}

// Create new template
export async function createTemplate(userId: string, templateData: Omit<Template, 'id' | 'createdAt' | 'updatedAt' | 'version'>) {
  try {
    const newTemplate = {
      ...templateData,
      creatorId: userId,
      // Rules require new templates to start unpublished with no usage
      isPublished: false,
      usageCount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
    }
    const docRef = await addDoc(collection(db, 'templates'), newTemplate)
    return docRef.id
  } catch (error) {
    console.error('Create template error:', error)
    throw error
  }
}

// Update template
export async function updateTemplate(templateId: string, updates: Partial<Template>) {
  try {
    const templateRef = doc(db, 'templates', templateId)
    // Immutable fields are rejected by the rules; never send them.
    const { id: _id, creatorId: _creatorId, usageCount: _usageCount, createdAt: _createdAt, ...safe } = updates
    void _id; void _creatorId; void _usageCount; void _createdAt
    await updateDoc(templateRef, { ...safe, updatedAt: Date.now() })
  } catch (error) {
    console.error('Update template error:', error)
    throw error
  }
}

// Publish template
export async function publishTemplate(templateId: string, revenuePercentage: number) {
  if (!Number.isFinite(revenuePercentage) || revenuePercentage < 0 || revenuePercentage > MAX_REVENUE_SHARE) {
    throw new Error(`Revenue share must be between 0 and ${MAX_REVENUE_SHARE}`)
  }
  try {
    const templateRef = doc(db, 'templates', templateId)
    await updateDoc(templateRef, {
      isPublished: true,
      revenuePercentage,
      updatedAt: Date.now(),
    })
  } catch (error) {
    console.error('Publish template error:', error)
    throw error
  }
}

// Unpublish template (required before it can be deleted)
export async function unpublishTemplate(templateId: string) {
  try {
    await updateDoc(doc(db, 'templates', templateId), { isPublished: false, updatedAt: Date.now() })
  } catch (error) {
    console.error('Unpublish template error:', error)
    throw error
  }
}

// Delete template (rules only allow deleting unpublished templates)
export async function deleteTemplate(templateId: string) {
  try {
    await deleteDoc(doc(db, 'templates', templateId))
  } catch (error) {
    console.error('Delete template error:', error)
    throw error
  }
}

// Template library: published templates with optional category and text filters.
// Filtering is client-side so only the (isPublished, usageCount) index is needed.
export async function getTemplatesLibrary(options: { category?: string; search?: string; limitCount?: number } = {}) {
  const all = await getPublishedTemplates(options.limitCount ?? 100)
  const search = options.search?.trim().toLowerCase()
  return all.filter((t) => {
    if (options.category && options.category !== 'All' && t.category !== options.category) return false
    if (!search) return true
    return (
      t.name.toLowerCase().includes(search) ||
      t.description.toLowerCase().includes(search) ||
      (t.tags || []).some((tag) => tag.toLowerCase().includes(search))
    )
  })
}

// Estimated earnings for a creator. This is an ESTIMATE derived from usage counts
// and a configurable ad-revenue-per-use constant (lib/revenue.ts), not a payout.
export interface RevenueSummary {
  totalUses: number
  estimatedEarnings: number
  perTemplate: Array<{ templateId: string; name: string; usageCount: number; revenuePercentage: number; estimatedEarnings: number }>
}

export async function getUserRevenueSummary(userId: string): Promise<RevenueSummary> {
  const templates = await getUserTemplates(userId)
  const perTemplate = templates
    .filter((t) => t.isPublished)
    .map((t) => ({
      templateId: t.id,
      name: t.name,
      usageCount: t.usageCount || 0,
      revenuePercentage: t.revenuePercentage || 0,
      estimatedEarnings: estimateEarnings(t.usageCount, t.revenuePercentage),
    }))
  return {
    totalUses: perTemplate.reduce((n, t) => n + t.usageCount, 0),
    estimatedEarnings: Math.round(perTemplate.reduce((n, t) => n + t.estimatedEarnings, 0) * 100) / 100,
    perTemplate,
  }
}

// ===== USER PROJECT OPERATIONS =====

// Create new user project (from a built-in or user-published template).
// For user-published templates owned by someone else, the project, the usage log
// and the usageCount increment are written in ONE batch, which is what the
// security rules require (see firestore.rules, templates/{id} update + usage create).
export async function createUserProject(
  userId: string,
  templateId: string,
  projectData: Omit<UserProject, 'id' | 'userId' | 'templateId' | 'createdAt' | 'updatedAt'>
) {
  try {
    const now = Date.now()
    const projectRef = doc(collection(db, 'userProjects'))
    const batch = writeBatch(db)
    batch.set(projectRef, {
      ...projectData,
      userId,
      templateId,
      createdAt: now,
      updatedAt: now,
    })

    if (projectData.templateSource === 'user') {
      const template = await getTemplate(templateId)
      if (template && template.isPublished && template.creatorId !== userId) {
        const usageRef = doc(db, 'templates', templateId, 'usage', `${userId}_${projectRef.id}`)
        batch.set(usageRef, {
          templateId,
          userId,
          creatorId: template.creatorId,
          ebookTitle: projectData.title,
          usedAt: now,
        } satisfies Omit<TemplateUsage, 'id'>)
        batch.update(doc(db, 'templates', templateId), {
          usageCount: increment(1),
          lastUsageProjectId: projectRef.id,
        })
      }
    }

    await batch.commit()
    return projectRef.id
  } catch (error) {
    console.error('Create user project error:', error)
    throw error
  }
}

// Get user's projects
export async function getUserProjects(userId: string) {
  try {
    const q = query(collection(db, 'userProjects'), where('userId', '==', userId))
    const snapshot = await getDocs(q)
    return snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id } as UserProject))
  } catch (error) {
    console.error('Get user projects error:', error)
    return []
  }
}

// Update user project
export async function updateUserProject(projectId: string, updates: Partial<UserProject>) {
  try {
    const projectRef = doc(db, 'userProjects', projectId)
    const { id: _id, userId: _userId, createdAt: _createdAt, ...safe } = updates
    void _id; void _userId; void _createdAt
    await updateDoc(projectRef, { ...safe, updatedAt: Date.now() })
  } catch (error) {
    console.error('Update user project error:', error)
    throw error
  }
}

// Get one project. Returns null when missing or not owned by the user.
export async function getUserProject(projectId: string): Promise<UserProject | null> {
  try {
    const snapshot = await getDoc(doc(db, 'userProjects', projectId))
    return snapshot.exists() ? ({ ...snapshot.data(), id: snapshot.id } as UserProject) : null
  } catch (error) {
    console.error('Get user project error:', error)
    return null
  }
}

// Delete a project (usage logs are kept so creator statistics stay accurate)
export async function deleteUserProject(projectId: string) {
  try {
    await deleteDoc(doc(db, 'userProjects', projectId))
  } catch (error) {
    console.error('Delete user project error:', error)
    throw error
  }
}

// ===== DRAFT OPERATIONS =====

// Save user draft (non-throwing -- logs errors but doesn't break the editor)
export async function saveUserDraft(userId: string, ebook: EBook) {
  try {
    const draftRef = doc(db, 'userDrafts', userId)
    await setDoc(draftRef, {
      ebook,
      userId,
      updatedAt: serverTimestamp(),
    }, { merge: true })
  } catch (error) {
    console.warn('Draft save failed (deploy Firestore rules to fix):', error)
  }
}

// Get user's current draft
export async function getUserDraft(userId: string): Promise<EBook | null> {
  try {
    const draftRef = doc(db, 'userDrafts', userId)
    const snapshot = await getDoc(draftRef)
    return snapshot.exists() ? snapshot.data().ebook : null
  } catch (error) {
    console.error('Get draft error:', error)
    return null
  }
}

// ===== SUGGESTIONS =====
// Anyone except the creator may suggest changes to a published template. Only the
// creator can approve or reject (see firestore.rules).

export async function createSuggestion(
  template: Pick<Template, 'id' | 'creatorId'>,
  user: { uid: string; displayName?: string | null },
  input: { title: string; description: string; changes: string; patch?: unknown }
) {
  if (template.creatorId === user.uid) throw new Error('You cannot suggest changes to your own template')
  const title = input.title.trim()
  const description = input.description.trim()
  const changes = input.changes.trim()
  if (!title || !description) throw new Error('Title and description are required')
  if (title.length > 100 || description.length > 1000 || changes.length > 2000) {
    throw new Error('Suggestion is too long')
  }
  const patch = sanitizePatch(input.patch)
  try {
    const ref = await addDoc(collection(db, 'templates', template.id, 'suggestions'), {
      templateId: template.id,
      suggestedBy: user.uid,
      suggestedByName: user.displayName || 'Anonymous',
      creatorId: template.creatorId,
      title,
      description,
      changes,
      ...(isEmptyPatch(patch) ? {} : { patch }),
      status: 'pending',
      createdAt: Date.now(),
    })
    return ref.id
  } catch (error) {
    console.error('Create suggestion error:', error)
    throw error
  }
}

// Suggestions on one of the creator's templates (creator only).
export async function getTemplateSuggestions(templateId: string, creatorId: string) {
  try {
    const q = query(collection(db, 'templates', templateId, 'suggestions'), where('creatorId', '==', creatorId))
    const snapshot = await getDocs(q)
    return snapshot.docs
      .map((d) => ({ ...d.data(), id: d.id } as TemplateSuggestion))
      .sort((a, b) => b.createdAt - a.createdAt)
  } catch (error) {
    console.error('Get suggestions error:', error)
    return []
  }
}

// Suggestions the signed-in user made on a template.
export async function getMySuggestions(templateId: string, userId: string) {
  try {
    const q = query(collection(db, 'templates', templateId, 'suggestions'), where('suggestedBy', '==', userId))
    const snapshot = await getDocs(q)
    return snapshot.docs
      .map((d) => ({ ...d.data(), id: d.id } as TemplateSuggestion))
      .sort((a, b) => b.createdAt - a.createdAt)
  } catch (error) {
    console.error('Get my suggestions error:', error)
    return []
  }
}

// Pending suggestion count per template id, for the creator dashboard badge.
export async function getPendingSuggestionCounts(creatorId: string): Promise<Record<string, number>> {
  try {
    const q = query(collectionGroup(db, 'suggestions'), where('creatorId', '==', creatorId))
    const snapshot = await getDocs(q)
    const counts: Record<string, number> = {}
    snapshot.docs.forEach((d) => {
      const data = d.data() as TemplateSuggestion
      if (data.status === 'pending') counts[data.templateId] = (counts[data.templateId] || 0) + 1
    })
    return counts
  } catch (error) {
    console.warn('Get pending suggestions failed:', error)
    return {}
  }
}

// Creator approves or rejects. On approval the template patch and the suggestion
// status change are committed in one batch, so a failure cannot leave them out of sync.
export async function resolveSuggestion(
  template: Template,
  suggestion: TemplateSuggestion,
  approve: boolean
) {
  if (suggestion.status !== 'pending') throw new Error('Suggestion was already resolved')
  try {
    const batch = writeBatch(db)
    if (approve) {
      const patch = sanitizePatch(suggestion.patch)
      if (!isEmptyPatch(patch)) {
        const { fonts, ...rest } = patch
        batch.update(doc(db, 'templates', template.id), {
          ...rest,
          ...(fonts ? { fonts: { heading: fonts.heading ?? template.fonts.heading, body: fonts.body ?? template.fonts.body } } : {}),
          version: (template.version || 1) + 1,
          updatedAt: Date.now(),
        })
      }
    }
    batch.update(doc(db, 'templates', template.id, 'suggestions', suggestion.id), {
      status: approve ? 'approved' : 'rejected',
      resolvedAt: Date.now(),
    })
    await batch.commit()
  } catch (error) {
    console.error('Resolve suggestion error:', error)
    throw error
  }
}

// Remove the auto-saved draft once its content lives in a project (non-throwing)
export async function clearUserDraft(userId: string) {
  try {
    await deleteDoc(doc(db, 'userDrafts', userId))
  } catch (error) {
    console.warn('Clear draft failed:', error)
  }
}
