'use client'

import type { Template, TemplateSuggestion, UserProject } from '@/lib/types'
import type { EBook } from '@/lib/templates'
import { sanitizePatch, isEmptyPatch } from '@/lib/suggestion-patch'
import type { DataBackend } from '../types'
import { assertValidRevenueShare, filterLibrary, normalizeSuggestionInput, summarizeRevenue } from '../shared'
import { api } from './http'

const enc = encodeURIComponent

async function getPublishedTemplates(limitCount = 50) {
  try {
    return (await api<{ templates: Template[] }>('GET', `templates?limit=${limitCount}`)).templates
  } catch (error) {
    console.error('Get published templates error:', error)
    return []
  }
}

async function getUserTemplates(_userId: string) {
  void _userId // the server scopes "mine" to the signed-in user
  try {
    return (await api<{ templates: Template[] }>('GET', 'templates?mine=1')).templates
  } catch (error) {
    console.error('Get user templates error:', error)
    return []
  }
}

async function getTemplate(templateId: string): Promise<Template | null> {
  try {
    return await api<Template>('GET', `templates/${enc(templateId)}`)
  } catch {
    return null
  }
}

export const customDataBackend: DataBackend = {
  id: 'custom',
  getPublishedTemplates,
  getUserTemplates,
  getTemplate,

  async createTemplate(userId, templateData) {
    const { id } = await api<{ id: string }>('POST', 'templates', {
      ...templateData,
      creatorId: userId,
      isPublished: false,
      usageCount: 0,
    })
    return id
  },

  async updateTemplate(templateId, updates) {
    const { id: _id, creatorId: _c, usageCount: _u, createdAt: _ca, ...safe } = updates
    void _id; void _c; void _u; void _ca
    await api('PATCH', `templates/${enc(templateId)}`, safe)
  },

  async publishTemplate(templateId, revenuePercentage) {
    assertValidRevenueShare(revenuePercentage)
    await api('POST', `templates/${enc(templateId)}/publish`, { revenuePercentage })
  },

  async unpublishTemplate(templateId) {
    await api('POST', `templates/${enc(templateId)}/unpublish`, {})
  },

  async deleteTemplate(templateId) {
    await api('DELETE', `templates/${enc(templateId)}`)
  },

  async getTemplatesLibrary(options = {}) {
    return filterLibrary(await getPublishedTemplates(options.limitCount ?? 100), options)
  },

  async getUserRevenueSummary(userId) {
    return summarizeRevenue(await getUserTemplates(userId))
  },

  // Usage is counted by the server when the project is created
  async createUserProject(_userId, templateId, projectData) {
    void _userId
    const { id } = await api<{ id: string }>('POST', 'projects', { ...projectData, templateId })
    return id
  },

  async getUserProjects(_userId) {
    void _userId
    try {
      return (await api<{ projects: UserProject[] }>('GET', 'projects')).projects
    } catch (error) {
      console.error('Get user projects error:', error)
      return []
    }
  },

  async updateUserProject(projectId, updates) {
    const { id: _id, userId: _u, createdAt: _c, ...safe } = updates
    void _id; void _u; void _c
    await api('PATCH', `projects/${enc(projectId)}`, safe)
  },

  async getUserProject(projectId) {
    try {
      return await api<UserProject>('GET', `projects/${enc(projectId)}`)
    } catch {
      return null
    }
  },

  async deleteUserProject(projectId) {
    await api('DELETE', `projects/${enc(projectId)}`)
  },

  // Non-throwing, like the Firebase provider: autosave must not break the editor
  async saveUserDraft(_userId, ebook: EBook) {
    void _userId
    try {
      await api('PUT', 'drafts/me', { ebook })
    } catch (error) {
      console.warn('Draft save failed:', error)
    }
  },

  async getUserDraft(_userId) {
    void _userId
    try {
      return (await api<{ ebook: EBook | null }>('GET', 'drafts/me')).ebook
    } catch (error) {
      console.error('Get draft error:', error)
      return null
    }
  },

  async clearUserDraft(_userId) {
    void _userId
    try {
      await api('DELETE', 'drafts/me')
    } catch (error) {
      console.warn('Clear draft failed:', error)
    }
  },

  async createSuggestion(template, user, input) {
    if (template.creatorId === user.uid) throw new Error('You cannot suggest changes to your own template')
    const { title, description, changes } = normalizeSuggestionInput(input)
    const patch = sanitizePatch(input.patch)
    const { id } = await api<{ id: string }>('POST', `templates/${enc(template.id)}/suggestions`, {
      title,
      description,
      changes,
      ...(isEmptyPatch(patch) ? {} : { patch }),
    })
    return id
  },

  async getTemplateSuggestions(templateId, _creatorId) {
    void _creatorId
    try {
      return (await api<{ suggestions: TemplateSuggestion[] }>('GET', `templates/${enc(templateId)}/suggestions?as=creator`)).suggestions
    } catch (error) {
      console.error('Get suggestions error:', error)
      return []
    }
  },

  async getMySuggestions(templateId, _userId) {
    void _userId
    try {
      return (await api<{ suggestions: TemplateSuggestion[] }>('GET', `templates/${enc(templateId)}/suggestions?as=mine`)).suggestions
    } catch (error) {
      console.error('Get my suggestions error:', error)
      return []
    }
  },

  async getPendingSuggestionCounts(_creatorId) {
    void _creatorId
    try {
      return (await api<{ counts: Record<string, number> }>('GET', 'suggestions/pending-counts')).counts
    } catch (error) {
      console.warn('Get pending suggestions failed:', error)
      return {}
    }
  },

  async resolveSuggestion(template, suggestion, approve) {
    if (suggestion.status !== 'pending') throw new Error('Suggestion was already resolved')
    await api('POST', `templates/${enc(template.id)}/suggestions/${enc(suggestion.id)}/resolve`, { approve })
  },
}
