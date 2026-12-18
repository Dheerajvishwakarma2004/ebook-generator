// Resolves a template id to either a built-in template (lib/templates.ts) or a
// community template stored in Firestore, and exposes what the editor needs.
import { templates as builtinTemplates, type EBookTemplate } from './templates'
import { getTemplate, createUserProject } from './firestore'
import type { Template } from './types'
import { sanitizeStyle, type CustomStyle } from './compile-validate'
import type { Positions } from './positions'

export interface ResolvedTemplate {
  id: string
  name: string
  source: 'builtin' | 'user'
  /** null when only a saved style snapshot remains (the template was deleted) */
  template: EBookTemplate | Template | null
  /** Inline style for the compile API. Built-in templates are looked up by id instead. */
  style?: CustomStyle
  /** Default layout from the template (user templates only) */
  positions: Positions
  creatorId?: string
}

export function styleOf(t: Pick<EBookTemplate, 'fonts' | 'accentColor' | 'coverStyle'>): CustomStyle {
  // Legacy or hand-edited templates may hold values the compile API rejects; fall back per field
  return sanitizeStyle(t)
}

/** Gives every chapter a non-empty, unique id (templates may contain duplicates or blanks). */
export function normalizeChapters<T extends { id?: string; title?: string; content?: string }>(
  chapters: T[] | undefined
): Array<{ id: string; title: string; content: string }> {
  const seen = new Set<string>()
  return (chapters ?? []).map((c, i) => {
    let id = typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 64) : String(i + 1)
    while (seen.has(id)) id = `${id}-${i + 1}`
    seen.add(id)
    return { id, title: c.title ?? '', content: c.content ?? '' }
  })
}

/**
 * Repairs chapters of a loaded project or draft (older data can hold duplicate or
 * blank ids, or no chapters at all). `changed` tells the caller to persist the fix.
 */
export function repairChapters<T extends { id?: string; title?: string; content?: string }>(
  chapters: T[] | undefined
): { chapters: Array<{ id: string; title: string; content: string }>; changed: boolean } {
  const fixed = normalizeChapters(chapters)
  if (fixed.length === 0) fixed.push({ id: '1', title: 'Chapter 1', content: '' })
  const original = chapters ?? []
  const changed =
    fixed.length !== original.length ||
    fixed.some((c, i) => c.id !== original[i]?.id || c.title !== original[i]?.title || c.content !== original[i]?.content)
  return { chapters: fixed, changed }
}

export async function resolveTemplate(id: string): Promise<ResolvedTemplate | null> {
  const builtin = builtinTemplates.find((t) => t.id === id)
  if (builtin) return { id, name: builtin.name, source: 'builtin', template: builtin, positions: {} }
  // Firestore ids are 20 chars of [A-Za-z0-9]; skip a pointless round trip for anything else
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return null
  const t = await getTemplate(id)
  if (!t) return null
  return {
    id: t.id,
    name: t.name,
    source: 'user',
    template: t,
    style: styleOf(t),
    positions: (t.elementPositions ?? {}) as Positions,
    creatorId: t.creatorId,
  }
}

/**
 * Template for an existing project. When the template was deleted after the project
 * was created, fall back to the style snapshot saved on the project, and to null
 * (built-in default styling) when there is none. Lookup errors are treated as deleted.
 */
export async function resolveProjectTemplate(
  templateId: string,
  savedStyle?: CustomStyle
): Promise<ResolvedTemplate | null> {
  let tpl: ResolvedTemplate | null = null
  try {
    tpl = await resolveTemplate(templateId)
  } catch {
    tpl = null
  }
  if (tpl) return { ...tpl, style: tpl.style ?? savedStyle }
  if (!savedStyle) return null
  return { id: templateId, name: 'Saved style', source: 'user', template: null, style: savedStyle, positions: {} }
}

/** Creates a new project from a template and logs usage. Returns the project id. */
export async function startProjectFromTemplate(userId: string, resolved: ResolvedTemplate): Promise<string> {
  if (!resolved.template) throw new Error('Template is no longer available')
  const d = resolved.template.defaultContent
  const chapters = normalizeChapters(d.chapters)
  if (chapters.length === 0) chapters.push({ id: '1', title: 'Chapter One', content: '' })
  return createUserProject(userId, resolved.id, {
    templateSource: resolved.source,
    title: d.title,
    author: d.author,
    subtitle: d.subtitle || '',
    chapters,
    customizations: resolved.style ? { style: resolved.style } : {},
    elementPositions: {},
    status: 'draft',
  })
}
