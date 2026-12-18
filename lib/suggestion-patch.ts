// Bounded patch a suggestion may carry. Only these template fields can change when
// the creator approves it. Everything else (creator, usage, revenue, publish state,
// chapters) is never touched by a suggestion.
import { COVER_STYLES, type CoverStyle } from './compile-validate'

export interface TemplatePatch {
  name?: string
  description?: string
  accentColor?: string
  coverStyle?: CoverStyle
  fonts?: { heading?: string; body?: string }
  tags?: string[]
}

const COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
const FONT_RE = /^[A-Za-z0-9 ,_-]{1,100}$/

/** Returns a clean patch containing only valid, allowed fields. Never throws. */
export function sanitizePatch(input: unknown): TemplatePatch {
  const out: TemplatePatch = {}
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return out
  const p = input as Record<string, unknown>

  if (typeof p.name === 'string' && p.name.trim() && p.name.length <= 100) out.name = p.name.trim()
  if (typeof p.description === 'string' && p.description.trim() && p.description.length <= 500) {
    out.description = p.description.trim()
  }
  if (typeof p.accentColor === 'string' && COLOR_RE.test(p.accentColor)) out.accentColor = p.accentColor
  if (typeof p.coverStyle === 'string' && (COVER_STYLES as readonly string[]).includes(p.coverStyle)) {
    out.coverStyle = p.coverStyle as CoverStyle
  }
  if (typeof p.fonts === 'object' && p.fonts !== null) {
    const f = p.fonts as Record<string, unknown>
    const fonts: NonNullable<TemplatePatch['fonts']> = {}
    if (typeof f.heading === 'string' && FONT_RE.test(f.heading)) fonts.heading = f.heading
    if (typeof f.body === 'string' && FONT_RE.test(f.body)) fonts.body = f.body
    if (fonts.heading || fonts.body) out.fonts = fonts
  }
  if (Array.isArray(p.tags)) {
    const tags = p.tags
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.trim())
      .filter((t) => t && t.length <= 30)
    if (tags.length) out.tags = Array.from(new Set(tags)).slice(0, 10)
  }
  return out
}

export function isEmptyPatch(patch: TemplatePatch): boolean {
  return Object.keys(patch).length === 0
}

/** Human readable one-line summary used in the suggestion list. */
export function describePatch(patch: TemplatePatch): string[] {
  const lines: string[] = []
  if (patch.name) lines.push(`Name: ${patch.name}`)
  if (patch.description) lines.push('Description updated')
  if (patch.accentColor) lines.push(`Accent colour: ${patch.accentColor}`)
  if (patch.coverStyle) lines.push(`Cover style: ${patch.coverStyle}`)
  if (patch.fonts?.heading) lines.push(`Heading font: ${patch.fonts.heading}`)
  if (patch.fonts?.body) lines.push(`Body font: ${patch.fonts.body}`)
  if (patch.tags) lines.push(`Tags: ${patch.tags.join(', ')}`)
  return lines
}
