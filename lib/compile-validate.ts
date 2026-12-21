// Validation and sanitising for the compile-ebook API payload.
import { POSITION_KEYS } from './types'

export const LIMITS = {
  title: 200,
  author: 200,
  subtitle: 300,
  chapters: 200,
  chapterTitle: 200,
  chapterContent: 200_000,
  totalContent: 2_000_000,
} as const

export const COVER_STYLES = ['classic', 'modern', 'bold', 'elegant', 'technical', 'creative'] as const
export type CoverStyle = (typeof COVER_STYLES)[number]

export interface CustomStyle {
  fonts: { heading: string; body: string }
  accentColor: string
  coverStyle: CoverStyle
}

export interface PositionInput {
  x?: number
  y?: number
  fontSize?: number
  hidden?: boolean
  align?: 'left' | 'center' | 'right'
}
export type Positions = Partial<Record<(typeof POSITION_KEYS)[number], PositionInput>>

export interface CompileInput {
  title: string
  author: string
  subtitle: string
  templateId?: string
  style?: CustomStyle
  positions?: Positions
  chapters: Array<{ id: string; title: string; content: string }>
}

export type ValidationResult = { ok: true; data: CompileInput } | { ok: false; error: string }

const COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
// Font stacks end up inside a <style> block, so only a conservative character set is allowed.
const FONT_RE = /^[A-Za-z0-9 ,_-]{1,100}$/

export function isValidColor(v: unknown): v is string {
  return typeof v === 'string' && COLOR_RE.test(v)
}

export function isValidFont(v: unknown): v is string {
  return typeof v === 'string' && FONT_RE.test(v)
}

export const DEFAULT_STYLE: CustomStyle = {
  fonts: { heading: 'Georgia, serif', body: 'Georgia, serif' },
  accentColor: '#2563EB',
  coverStyle: 'classic',
}

/**
 * Coerces a possibly legacy or malformed style (older community templates, partial data)
 * into one that passes the compile API, using safe defaults per field.
 */
export function sanitizeStyle(t: unknown): CustomStyle {
  const o = isObject(t) ? t : {}
  const f = isObject(o.fonts) ? o.fonts : {}
  return {
    fonts: {
      heading: isValidFont(f.heading) ? f.heading : DEFAULT_STYLE.fonts.heading,
      body: isValidFont(f.body) ? f.body : DEFAULT_STYLE.fonts.body,
    },
    accentColor: isValidColor(o.accentColor) ? o.accentColor : DEFAULT_STYLE.accentColor,
    coverStyle:
      typeof o.coverStyle === 'string' && (COVER_STYLES as readonly string[]).includes(o.coverStyle)
        ? (o.coverStyle as CoverStyle)
        : DEFAULT_STYLE.coverStyle,
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function str(v: unknown, field: string, max: number, required: boolean): string | { error: string } {
  if (v === undefined || v === null) {
    return required ? { error: `${field} is required` } : ''
  }
  if (typeof v !== 'string') return { error: `${field} must be a string` }
  if (required && !v.trim()) return { error: `${field} is required` }
  if (v.length > max) return { error: `${field} must be at most ${max} characters` }
  return v
}

export function parseStyle(v: unknown): CustomStyle | { error: string } {
  if (!isObject(v) || !isObject(v.fonts)) return { error: 'style must include fonts' }
  const { heading, body } = v.fonts
  if (typeof heading !== 'string' || !FONT_RE.test(heading)) return { error: 'style.fonts.heading is invalid' }
  if (typeof body !== 'string' || !FONT_RE.test(body)) return { error: 'style.fonts.body is invalid' }
  if (typeof v.accentColor !== 'string' || !COLOR_RE.test(v.accentColor)) {
    return { error: 'style.accentColor must be a hex colour such as #2563EB' }
  }
  if (typeof v.coverStyle !== 'string' || !(COVER_STYLES as readonly string[]).includes(v.coverStyle)) {
    return { error: 'style.coverStyle is invalid' }
  }
  return {
    fonts: { heading, body },
    accentColor: v.accentColor,
    coverStyle: v.coverStyle as CoverStyle,
  }
}

export function parsePositions(v: unknown): Positions | { error: string } {
  if (!isObject(v)) return { error: 'positions must be an object' }
  const out: Positions = {}
  for (const key of Object.keys(v)) {
    if (!(POSITION_KEYS as readonly string[]).includes(key)) return { error: `positions.${key} is not a supported element` }
    const p = v[key]
    if (!isObject(p)) return { error: `positions.${key} must be an object` }
    const pos: PositionInput = {}
    for (const field of ['x', 'y'] as const) {
      if (p[field] === undefined) continue
      const n = p[field]
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100) {
        return { error: `positions.${key}.${field} must be a number from 0 to 100` }
      }
      pos[field] = n
    }
    if (p.fontSize !== undefined) {
      if (typeof p.fontSize !== 'number' || !Number.isFinite(p.fontSize) || p.fontSize < 6 || p.fontSize > 96) {
        return { error: `positions.${key}.fontSize must be a number from 6 to 96` }
      }
      pos.fontSize = p.fontSize
    }
    if (p.hidden !== undefined) {
      if (typeof p.hidden !== 'boolean') return { error: `positions.${key}.hidden must be a boolean` }
      pos.hidden = p.hidden
    }
    if (p.align !== undefined) {
      if (p.align !== 'left' && p.align !== 'center' && p.align !== 'right') {
        return { error: `positions.${key}.align is invalid` }
      }
      pos.align = p.align
    }
    out[key as (typeof POSITION_KEYS)[number]] = pos
  }
  return out
}

export function validateCompileRequest(input: unknown): ValidationResult {
  if (!isObject(input)) return { ok: false, error: 'Body must be a JSON object' }

  const title = str(input.title, 'title', LIMITS.title, true)
  if (typeof title !== 'string') return { ok: false, error: title.error }
  const author = str(input.author, 'author', LIMITS.author, true)
  if (typeof author !== 'string') return { ok: false, error: author.error }
  const subtitle = str(input.subtitle, 'subtitle', LIMITS.subtitle, false)
  if (typeof subtitle !== 'string') return { ok: false, error: subtitle.error }
  const templateId = str(input.templateId, 'templateId', 128, false)
  if (typeof templateId !== 'string') return { ok: false, error: templateId.error }

  if (!Array.isArray(input.chapters)) return { ok: false, error: 'chapters must be an array' }
  if (input.chapters.length === 0) return { ok: false, error: 'at least one chapter is required' }
  if (input.chapters.length > LIMITS.chapters) {
    return { ok: false, error: `at most ${LIMITS.chapters} chapters are allowed` }
  }

  let total = 0
  const chapters: CompileInput['chapters'] = []
  for (let i = 0; i < input.chapters.length; i++) {
    const ch: unknown = input.chapters[i]
    if (!isObject(ch)) return { ok: false, error: `chapters[${i}] must be an object` }
    const chTitle = str(ch.title, `chapters[${i}].title`, LIMITS.chapterTitle, false)
    if (typeof chTitle !== 'string') return { ok: false, error: chTitle.error }
    const content = str(ch.content, `chapters[${i}].content`, LIMITS.chapterContent, false)
    if (typeof content !== 'string') return { ok: false, error: content.error }
    total += content.length
    if (total > LIMITS.totalContent) return { ok: false, error: 'total content is too large' }
    chapters.push({ id: typeof ch.id === 'string' ? ch.id.slice(0, 64) : String(i + 1), title: chTitle, content })
  }

  let style: CustomStyle | undefined
  if (input.style !== undefined && input.style !== null) {
    const parsedStyle = parseStyle(input.style)
    if ('error' in parsedStyle) return { ok: false, error: parsedStyle.error }
    style = parsedStyle
  }

  let positions: Positions | undefined
  if (input.positions !== undefined && input.positions !== null) {
    const parsedPositions = parsePositions(input.positions)
    if ('error' in parsedPositions) return { ok: false, error: parsedPositions.error }
    positions = parsedPositions
  }

  return {
    ok: true,
    data: { title, author, subtitle, templateId: templateId || undefined, style, positions, chapters },
  }
}

export interface ChapterInput {
  id: string
  title: string
  content: string
}

/**
 * Validates a stored book body (project, draft or template sample content) with the same
 * limits the compile API enforces, so anything that can be saved can also be exported.
 * Unknown chapter keys are dropped (the returned chapters hold only id, title, content).
 */
export function validateBookContent(
  v: unknown,
  opts: { requireChapters?: boolean } = {}
): { ok: true; chapters: ChapterInput[] } | { ok: false; error: string } {
  if (!Array.isArray(v)) return { ok: false, error: 'chapters must be an array' }
  if (opts.requireChapters && v.length === 0) return { ok: false, error: 'at least one chapter is required' }
  if (v.length > LIMITS.chapters) return { ok: false, error: `at most ${LIMITS.chapters} chapters are allowed` }
  let total = 0
  const chapters: ChapterInput[] = []
  for (let i = 0; i < v.length; i++) {
    const ch: unknown = v[i]
    if (!isObject(ch)) return { ok: false, error: `chapters[${i}] must be an object` }
    if (ch.id !== undefined && (typeof ch.id !== 'string' || ch.id.length > 64)) return { ok: false, error: `chapters[${i}].id is invalid` }
    const title = str(ch.title, `chapters[${i}].title`, LIMITS.chapterTitle, false)
    if (typeof title !== 'string') return { ok: false, error: title.error }
    const content = str(ch.content, `chapters[${i}].content`, LIMITS.chapterContent, false)
    if (typeof content !== 'string') return { ok: false, error: content.error }
    total += content.length
    if (total > LIMITS.totalContent) return { ok: false, error: 'total content is too large' }
    chapters.push({ id: typeof ch.id === 'string' ? ch.id : String(i + 1), title, content })
  }
  return { ok: true, chapters }
}
