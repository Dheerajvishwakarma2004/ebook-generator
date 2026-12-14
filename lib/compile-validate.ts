// Validation and sanitising for the compile-ebook API payload.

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

export interface CompileInput {
  title: string
  author: string
  subtitle: string
  templateId?: string
  style?: CustomStyle
  chapters: Array<{ id: string; title: string; content: string }>
}

export type ValidationResult = { ok: true; data: CompileInput } | { ok: false; error: string }

const COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
// Font stacks end up inside a <style> block, so only a conservative character set is allowed.
const FONT_RE = /^[A-Za-z0-9 ,_-]{1,100}$/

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

function parseStyle(v: unknown): CustomStyle | { error: string } {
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

  return {
    ok: true,
    data: { title, author, subtitle, templateId: templateId || undefined, style, chapters },
  }
}
