// Logic that does not depend on where data is stored. Both providers use it.
import type { Template } from '@/lib/types'
import { estimateEarnings, MAX_REVENUE_SHARE } from '@/lib/revenue'

export interface RevenueSummary {
  totalUses: number
  estimatedEarnings: number
  perTemplate: Array<{ templateId: string; name: string; usageCount: number; revenuePercentage: number; estimatedEarnings: number }>
}

export function assertValidRevenueShare(revenuePercentage: number) {
  if (!Number.isFinite(revenuePercentage) || revenuePercentage < 0 || revenuePercentage > MAX_REVENUE_SHARE) {
    throw new Error(`Revenue share must be between 0 and ${MAX_REVENUE_SHARE}`)
  }
}

export function filterLibrary(all: Template[], options: { category?: string; search?: string }) {
  const search = options.search?.trim().toLowerCase()
  return all.filter((t) => {
    if (options.category && options.category !== 'All' && t.category !== options.category) return false
    if (!search) return true
    return (
      t.name.toLowerCase().includes(search) ||
      t.description.toLowerCase().includes(search) ||
      (t.creatorName || '').toLowerCase().includes(search) ||
      (t.tags || []).some((tag) => tag.toLowerCase().includes(search))
    )
  })
}

export function summarizeRevenue(templates: Template[]): RevenueSummary {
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

/** Validation shared by both providers before a suggestion is created. */
export function normalizeSuggestionInput(input: { title: string; description: string; changes: string }) {
  const title = input.title.trim()
  const description = input.description.trim()
  const changes = input.changes.trim()
  if (!title || !description) throw new Error('Title and description are required')
  if (title.length > 100 || description.length > 1000 || changes.length > 2000) {
    throw new Error('Suggestion is too long')
  }
  return { title, description, changes }
}
