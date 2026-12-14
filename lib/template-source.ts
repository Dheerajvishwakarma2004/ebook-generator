// Resolves a template id to either a built-in template (lib/templates.ts) or a
// community template stored in Firestore, and exposes what the editor needs.
import { templates as builtinTemplates, type EBookTemplate } from './templates'
import { getTemplate, createUserProject } from './firestore'
import type { Template } from './types'
import type { CustomStyle } from './compile-validate'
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
  return { fonts: { heading: t.fonts.heading, body: t.fonts.body }, accentColor: t.accentColor, coverStyle: t.coverStyle }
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

/** Creates a new project from a template and logs usage. Returns the project id. */
export async function startProjectFromTemplate(userId: string, resolved: ResolvedTemplate): Promise<string> {
  if (!resolved.template) throw new Error('Template is no longer available')
  const d = resolved.template.defaultContent
  return createUserProject(userId, resolved.id, {
    templateSource: resolved.source,
    title: d.title,
    author: d.author,
    subtitle: d.subtitle || '',
    chapters: d.chapters.map((c) => ({ id: c.id, title: c.title, content: c.content })),
    customizations: resolved.style ? { style: resolved.style } : {},
    elementPositions: {},
    status: 'draft',
  })
}
