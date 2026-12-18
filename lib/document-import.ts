// "Smart import": turns a dropped plain text or Markdown document into template
// content (title, author, chapters) plus style hints. It is a deterministic
// heuristic, not an AI model. Nothing leaves the browser.

export const MAX_IMPORT_CHARS = 500_000
export const MAX_IMPORT_CHAPTERS = 100
export const ACCEPTED_EXTENSIONS = ['.txt', '.md', '.markdown'] as const

export type ImportCoverStyle = 'classic' | 'modern' | 'bold' | 'elegant' | 'technical' | 'creative'

export interface StyleHints {
  coverStyle: ImportCoverStyle
  fonts: { heading: string; body: string }
  accentColor: string
  category: string
  reasons: string[]
}

export interface ImportedDocument {
  title: string
  author: string
  subtitle: string
  chapters: Array<{ id: string; title: string; content: string }>
  style: StyleHints
  warnings: string[]
}

const NUMBER_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty'
const CHAPTER_RE = new RegExp(
  `^(?:chapter|part|section)\\s+(?:\\d+|[ivxlc]+|${NUMBER_WORDS})\\b[\\s.:\\-\\u2013\\u2014]*.{0,100}$`,
  'i'
)
const NUMBERED_RE = /^\d{1,3}[.)]\s+[A-Z\u00C0-\u024F].{0,80}$/
const MD_HEADING_RE = /^(#{1,3})\s+(.+?)\s*#*\s*$/

export function isAcceptedFile(name: string): boolean {
  const lower = name.toLowerCase()
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

function stripMarkdown(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s?/, '')
    .replace(/^\s*[*+]\s+/, '- ')
}

function isAllCapsHeading(line: string, prev: string, next: string): boolean {
  const t = line.trim()
  if (t.length < 3 || t.length > 60) return false
  if (!/[A-Z]/.test(t) || t !== t.toUpperCase() || /[a-z]/.test(t)) return false
  if (/[.!?]$/.test(t)) return false
  return prev.trim() === '' && next.trim() === ''
}

function detectStyle(text: string): StyleHints {
  const lower = text.toLowerCase()
  const count = (re: RegExp) => (lower.match(re) || []).length
  const score = {
    technical: count(/\b(api|function|install|config|server|database|code|command|endpoint|variable)\b/g) + count(/```/g) * 3,
    elegant: count(/\b(abstract|references|theorem|hypothesis|methodology|et al|figure \d|bibliography)\b/g) * 2,
    bold: count(/\b(revenue|market|quarter|strategy|stakeholder|growth|kpi|forecast)\b/g) * 2,
    creative: count(/\b(i remember|my life|childhood|memoir|dear |years ago|my mother|my father)\b/g) * 2,
    classic: count(/["\u201C][^"\u201D]{3,}["\u201D]/g) + count(/\b(said|replied|whispered|he walked|she walked)\b/g),
  }
  const entries = Object.entries(score) as Array<[ImportCoverStyle, number]>
  entries.sort((a, b) => b[1] - a[1])
  const [best, bestScore] = entries[0]
  const coverStyle: ImportCoverStyle = bestScore >= 3 ? best : 'modern'
  const reasons = bestScore >= 3 ? [`Vocabulary matches the "${coverStyle}" style (score ${bestScore})`] : ['No strong signal, using the modern style']

  const sans = 'system-ui, -apple-system, sans-serif'
  const serif = 'Georgia, serif'
  const table: Record<ImportCoverStyle, Omit<StyleHints, 'reasons' | 'coverStyle'>> = {
    classic: { fonts: { heading: serif, body: serif }, accentColor: '#8B7355', category: 'Fiction' },
    modern: { fonts: { heading: sans, body: sans }, accentColor: '#2563EB', category: 'Non-Fiction' },
    bold: { fonts: { heading: sans, body: sans }, accentColor: '#0F766E', category: 'Business' },
    elegant: { fonts: { heading: sans, body: serif }, accentColor: '#166534', category: 'Academic' },
    technical: { fonts: { heading: sans, body: sans }, accentColor: '#9333EA', category: 'Technical' },
    creative: { fonts: { heading: serif, body: serif }, accentColor: '#B45309', category: 'Biography' },
  }
  return { coverStyle, reasons, ...table[coverStyle] }
}

interface Heading {
  line: number
  level: number // 1 = top
  text: string
}

export function importDocument(raw: string): ImportedDocument {
  const warnings: string[] = []
  let text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (text.length > MAX_IMPORT_CHARS) {
    text = text.slice(0, MAX_IMPORT_CHARS)
    warnings.push(`Document was truncated to ${MAX_IMPORT_CHARS} characters`)
  }

  // Drop code fence markers but keep the code lines
  const lines = text.split('\n').filter((l) => !/^\s*```/.test(l))

  // ----- find headings -----
  const headings: Heading[] = []
  lines.forEach((line, idx) => {
    const t = line.trim()
    if (!t) return
    const md = MD_HEADING_RE.exec(t)
    if (md) {
      headings.push({ line: idx, level: md[1].length, text: stripMarkdown(md[2]) })
      return
    }
    if (CHAPTER_RE.test(t) || NUMBERED_RE.test(t) || isAllCapsHeading(line, lines[idx - 1] ?? '', lines[idx + 1] ?? '')) {
      // a heading must be followed by content, not another heading line right away at EOF
      headings.push({ line: idx, level: 2, text: stripMarkdown(t) })
    }
  })

  // ----- title and chapter level -----
  let title = ''
  let chapterHeadings = headings
  const h1 = headings.filter((h) => h.level === 1)
  const hasMdSubheadings = headings.some((h) => h.level >= 2)
  let titleLine = -1
  if (h1.length === 1 && hasMdSubheadings) {
    title = h1[0].text
    titleLine = h1[0].line
    chapterHeadings = headings.filter((h) => h !== h1[0])
  }

  // First non-empty line can serve as the title when no explicit one exists
  const firstIdx = lines.findIndex((l) => l.trim() !== '')
  if (!title && firstIdx !== -1) {
    const first = lines[firstIdx].trim()
    const isHeading = headings.some((h) => h.line === firstIdx)
    if (!isHeading && first.length <= 100 && !/[.!?]$/.test(first)) {
      title = stripMarkdown(first)
      titleLine = firstIdx
    } else if (isHeading && headings.find((h) => h.line === firstIdx)?.level === 1 && chapterHeadings.length > 1) {
      title = headings.find((h) => h.line === firstIdx)!.text
      titleLine = firstIdx
      chapterHeadings = headings.filter((h) => h.line !== firstIdx)
    }
  }
  if (!title) title = 'Untitled Document'

  // ----- author / subtitle in the first lines -----
  let author = ''
  let subtitle = ''
  const authorLines = new Set<number>()
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const m = /^\s*(?:by|author)\s*[:\-]?\s+(.{2,80})$/i.exec(lines[i])
    if (m && !author && (i !== titleLine)) {
      author = stripMarkdown(m[1].trim())
      authorLines.add(i)
    }
  }
  if (titleLine !== -1) {
    for (let i = titleLine + 1; i < Math.min(lines.length, titleLine + 4); i++) {
      const t = lines[i].trim()
      if (!t || authorLines.has(i)) continue
      if (headings.some((h) => h.line === i)) break
      if (t.length <= 120 && !/[.!?]$/.test(t) && !subtitle) {
        subtitle = stripMarkdown(t)
        authorLines.add(i)
      }
      break
    }
  }

  // ----- chapters -----
  const cleanBlock = (from: number, to: number) =>
    lines
      .slice(from, to)
      .map((l, k) => (authorLines.has(from + k) || from + k === titleLine ? '' : stripMarkdown(l)))
      .join('\n')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()

  const chapters: ImportedDocument['chapters'] = []
  const sorted = [...chapterHeadings].sort((a, b) => a.line - b.line)

  if (sorted.length === 0) {
    const body = cleanBlock(0, lines.length)
    const paragraphs = body.split(/\n{2,}/).filter(Boolean)
    // No structure found: split long text into parts of roughly 3000 characters
    let current: string[] = []
    let size = 0
    const flush = () => {
      if (current.length) {
        chapters.push({ id: String(chapters.length + 1), title: `Part ${chapters.length + 1}`, content: current.join('\n\n') })
        current = []
        size = 0
      }
    }
    for (const p of paragraphs) {
      if (size > 3000) flush()
      current.push(p)
      size += p.length
    }
    flush()
    if (chapters.length === 1) chapters[0].title = 'Chapter 1'
    warnings.push('No headings found, content was split into parts automatically')
  } else {
    const introContent = cleanBlock(0, sorted[0].line)
    // Text before the first heading becomes a preface unless it is only the title block
    if (introContent && introContent !== title && introContent.length > 40) {
      chapters.push({ id: '1', title: 'Preface', content: introContent })
    }
    sorted.forEach((h, n) => {
      const end = n + 1 < sorted.length ? sorted[n + 1].line : lines.length
      chapters.push({ id: String(chapters.length + 1), title: h.text, content: cleanBlock(h.line + 1, end) })
    })
  }

  let result = chapters.filter((c) => c.title || c.content)
  if (result.length > MAX_IMPORT_CHAPTERS) {
    result = result.slice(0, MAX_IMPORT_CHAPTERS)
    warnings.push(`Only the first ${MAX_IMPORT_CHAPTERS} chapters were kept`)
  }
  if (result.length === 0) {
    result = [{ id: '1', title: 'Chapter 1', content: '' }]
    warnings.push('The document was empty')
  }

  return {
    title: title.slice(0, 200),
    author: author.slice(0, 200),
    subtitle: subtitle.slice(0, 300),
    chapters: result.map((c, i) => ({ id: String(i + 1), title: c.title.slice(0, 200), content: c.content })),
    style: detectStyle(text),
    warnings,
  }
}
