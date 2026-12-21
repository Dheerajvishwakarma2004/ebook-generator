// A small, safe LaTeX-subset reader. It does NOT run TeX. It extracts the document
// structure (title, author, chapters) and converts light markup to plain text or
// escaped HTML. Anything outside the supported subset is dropped, and commands
// that touch files, shell, macros or the network are removed and reported.
//
// Supported: \title \author \subtitle \maketitle (ignored), \chapter \section
// \subsection \subsubsection, \textbf \textit \emph \underline \texttt \textsc,
// itemize and enumerate (with \item, nestable), \\ \newline \par, escaped
// characters (\% \& \$ \# \_ \{ \}), comments (%), ~ and -- / ---.

export const MAX_LATEX_LENGTH = 200_000

// Commands removed together with their arguments. Reported in `warnings`.
const DANGEROUS = new Set([
  'input', 'include', 'includeonly', 'write', 'immediate', 'openout', 'openin', 'closeout', 'read',
  'catcode', 'def', 'edef', 'gdef', 'xdef', 'let', 'newcommand', 'renewcommand', 'providecommand',
  'newenvironment', 'renewenvironment', 'usepackage', 'RequirePackage', 'verbatiminput',
  'lstinputlisting', 'csname', 'expandafter', 'directlua', 'luaexec', 'special', 'href', 'url',
  'includegraphics', 'import', 'subimport', 'InputIfFileExists', 'openright', 'shell',
])

// Commands that are valid LaTeX but carry no content for this renderer. Dropped silently.
const IGNORED = new Set([
  'documentclass', 'title', 'author', 'subtitle', 'maketitle', 'tableofcontents', 'date', 'today', 'pagestyle', 'thispagestyle',
  'clearpage', 'newpage', 'cleardoublepage', 'noindent', 'centering', 'label', 'hline',
  'frontmatter', 'mainmatter', 'backmatter', 'vspace', 'hspace', 'bigskip', 'medskip', 'smallskip',
  'protect', 'normalsize', 'large', 'Large', 'LARGE', 'small', 'footnotesize', 'tiny',
])

const DEFINERS = new Set(['def', 'edef', 'gdef', 'xdef', 'let', 'newcommand', 'renewcommand', 'providecommand'])

// Ignored commands whose {argument} must be skipped too.
const WITH_ARGUMENT = new Set([
  'title', 'author', 'subtitle', 'date', 'documentclass', 'vspace', 'hspace', 'label', 'pagestyle', 'thispagestyle',
])

const INLINE_WRAP: Record<string, [string, string]> = {
  textbf: ['<strong>', '</strong>'],
  textit: ['<em>', '</em>'],
  emph: ['<em>', '</em>'],
  underline: ['<u>', '</u>'],
  texttt: ['<code>', '</code>'],
  textsc: ['<span style="font-variant:small-caps">', '</span>'],
}

const HEADINGS: Record<string, string> = {
  chapter: 'h2',
  section: 'h3',
  subsection: 'h4',
  subsubsection: 'h5',
  paragraph: 'h5',
}

type Mode = 'html' | 'text'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

// Reads a balanced {...} group starting at src[start] === '{'. Returns the inner
// text and the index just after the closing brace. Unbalanced input consumes the rest.
function readGroup(src: string, start: number): { inner: string; end: number } {
  let depth = 0
  for (let i = start; i < src.length; i++) {
    const c = src[i]
    if (c === '\\') {
      i++
      continue
    }
    if (c === '%') {
      while (i < src.length && src[i] !== '\n') i++
      continue
    }
    if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return { inner: src.slice(start + 1, i), end: i + 1 }
    }
  }
  return { inner: src.slice(start + 1), end: src.length }
}

function skipSpaces(src: string, i: number): number {
  while (i < src.length && (src[i] === ' ' || src[i] === '\t' || src[i] === '\n' || src[i] === '\r')) i++
  return i
}

// Skips any number of optional [..] and {..} arguments (used for removed commands).
function skipArgs(src: string, i: number, maxGroups = 2): number {
  let groups = 0
  for (;;) {
    const j = skipSpaces(src, i)
    if (src[j] === '[') {
      const close = src.indexOf(']', j)
      if (close === -1) return src.length
      i = close + 1
    } else if (src[j] === '{' && groups < maxGroups) {
      i = readGroup(src, j).end
      groups++
    } else {
      return i
    }
  }
}

// Finds the matching \end{env} for a \begin{env} whose body starts at `from`.
function findEnvEnd(src: string, env: string, from: number): { bodyEnd: number; end: number } {
  const re = new RegExp(`\\\\(begin|end)\\{${env.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`, 'g')
  re.lastIndex = from
  let depth = 1
  let m: RegExpExecArray | null
  while ((m = re.exec(src))) {
    depth += m[1] === 'begin' ? 1 : -1
    if (depth === 0) return { bodyEnd: m.index, end: m.index + m[0].length }
  }
  return { bodyEnd: src.length, end: src.length }
}

// Splits a list body into items at top-level \item commands.
function splitItems(body: string): string[] {
  const items: string[] = []
  let depth = 0
  let last = -1
  const re = /\\(begin|end)\{[^}]*\}|\\item\b/g
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    if (m[1] === 'begin') depth++
    else if (m[1] === 'end') depth--
    else if (depth === 0) {
      if (last !== -1) items.push(body.slice(last, m.index))
      last = m.index + m[0].length
    }
  }
  if (last !== -1) items.push(body.slice(last))
  return items
}

interface Ctx {
  mode: Mode
  removed: Set<string>
}

function render(src: string, ctx: Ctx): string {
  const html = ctx.mode === 'html'
  const esc = (s: string) => (html ? escapeHtml(s) : s)
  let out = ''
  let i = 0

  while (i < src.length) {
    const c = src[i]

    if (c === '%') {
      while (i < src.length && src[i] !== '\n') i++
      continue
    }

    if (c === '\\') {
      const next = src[i + 1]
      if (next === undefined) break

      if (!/[A-Za-z]/.test(next)) {
        i += 2
        if (next === '\\') out += html ? '<br/>' : '\n'
        else if ('%&$#_{}'.includes(next)) out += esc(next)
        else if (next === ',' || next === ';' || next === ' ' || next === '!') out += next === '!' ? '' : ' '
        // any other control symbol is dropped
        continue
      }

      let j = i + 1
      while (j < src.length && /[A-Za-z*]/.test(src[j])) j++
      const name = src.slice(i + 1, j).replace(/\*$/, '')
      i = j

      if (DANGEROUS.has(name) || name === 'write') {
        ctx.removed.add(name)
        while (i < src.length && /\d/.test(src[i])) i++ // \write18
        // \def\name{...} and friends take a control sequence before the group
        const k = skipSpaces(src, i)
        if (src[k] === '\\' && DEFINERS.has(name)) {
          let e = k + 1
          while (e < src.length && /[A-Za-z]/.test(src[e])) e++
          i = e
        }
        i = skipArgs(src, i)
        continue
      }
      if (IGNORED.has(name)) {
        if (WITH_ARGUMENT.has(name)) i = skipArgs(src, i, 1)
        continue
      }

      if (name === 'par' || name === 'newline' || name === 'linebreak') {
        out += name === 'par' ? '\n\n' : html ? '<br/>' : '\n'
        continue
      }
      if (name === 'LaTeX' || name === 'TeX') {
        out += name
        continue
      }

      if (name === 'begin') {
        const k = skipSpaces(src, i)
        if (src[k] !== '{') continue
        const { inner: env, end } = readGroup(src, k)
        const envName = env.trim()
        const { bodyEnd, end: after } = findEnvEnd(src, envName, end)
        const body = src.slice(end, bodyEnd)
        i = after
        if (envName === 'document') {
          out += render(body, ctx)
        } else if (envName === 'itemize' || envName === 'enumerate') {
          const items = splitItems(body).map((it) => render(it, ctx).trim())
          if (html) {
            const tag = envName === 'itemize' ? 'ul' : 'ol'
            out += `\n\n<${tag}>${items.map((it) => `<li>${it.replace(/\n\n/g, '<br/>')}</li>`).join('')}</${tag}>\n\n`
          } else {
            out += '\n' + items.map((it, n) => `${envName === 'itemize' ? '-' : `${n + 1}.`} ${it.replace(/\n+/g, ' ')}`).join('\n') + '\n'
          }
        } else if (envName === 'verbatim') {
          out += html ? `\n\n<pre>${escapeHtml(body.replace(/^\n/, ''))}</pre>\n\n` : '\n' + body.trim() + '\n'
        } else {
          // Unknown environments: keep their text content only.
          out += render(body, ctx)
        }
        continue
      }
      if (name === 'end') {
        i = skipArgs(src, i, 1)
        continue
      }
      if (name === 'item') continue // stray \item outside a list

      const wrap = INLINE_WRAP[name]
      const heading = HEADINGS[name]
      if (wrap || heading) {
        let k = skipSpaces(src, i)
        if (src[k] === '[') {
          const close = src.indexOf(']', k)
          k = close === -1 ? src.length : skipSpaces(src, close + 1)
        }
        if (src[k] !== '{') {
          i = k
          continue
        }
        const { inner, end } = readGroup(src, k)
        i = end
        const rendered = render(inner, ctx).trim()
        if (heading) {
          out += html ? `\n\n<${heading}>${rendered}</${heading}>\n\n` : `\n\n${rendered}\n\n`
        } else if (html) {
          out += wrap[0] + rendered + wrap[1]
        } else {
          out += rendered
        }
        continue
      }

      // Unknown command: drop the name, keep the content of a following {group}
      // (the group is rendered by the main loop because braces are transparent).
      continue
    }

    if (c === '{' || c === '}') {
      i++
      continue
    }

    if (c === '~') {
      out += html ? '&nbsp;' : ' '
      i++
      continue
    }

    if (c === '-' && src[i + 1] === '-') {
      if (src[i + 2] === '-') {
        out += '\u2014'
        i += 3
      } else {
        out += '\u2013'
        i += 2
      }
      continue
    }

    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      let j = i
      let newlines = 0
      while (j < src.length && /[ \t\r\n]/.test(src[j])) {
        if (src[j] === '\n') newlines++
        j++
      }
      // Blank line = paragraph break. A trailing comment line does not matter here.
      out += newlines >= 2 ? '\n\n' : ' '
      i = j
      continue
    }

    out += esc(c)
    i++
  }

  return out
}

function wrapParagraphs(rendered: string): string {
  return rendered
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => (/^<(h[1-6]|ul|ol|pre)\b/.test(chunk) ? chunk : `<p>${chunk}</p>`))
    .join('\n')
}

function tidyText(rendered: string): string {
  return rendered
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// Reads the first \name{...} (optionally with [..]) and returns its raw argument.
function findArgument(src: string, name: string): string | null {
  const re = new RegExp(`\\\\${name}\\s*(?:\\[[^\\]]*\\])?\\s*\\{`)
  const m = re.exec(src)
  if (!m) return null
  return readGroup(src, m.index + m[0].length - 1).inner
}

function headingStarts(body: string, name: string): Array<{ index: number; titleEnd: number; title: string }> {
  const re = new RegExp(`\\\\${name}\\*?\\s*(?:\\[[^\\]]*\\])?\\s*\\{`, 'g')
  const found: Array<{ index: number; titleEnd: number; title: string }> = []
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    // ignore commented-out headings
    const lineStart = body.lastIndexOf('\n', m.index) + 1
    if (/(^|[^\\])%/.test(body.slice(lineStart, m.index))) continue
    const { inner, end } = readGroup(body, m.index + m[0].length - 1)
    found.push({ index: m.index, titleEnd: end, title: inner })
    re.lastIndex = end
  }
  return found
}

export interface ParsedLatex {
  title: string
  author: string
  subtitle: string
  chapters: Array<{ id: string; title: string; content: string }>
  /** Sanitised HTML preview of the whole document. Safe to inject: all text is escaped. */
  html: string
  /** Human readable notes: removed commands, truncation. */
  warnings: string[]
}

export function parseLatex(source: string): ParsedLatex {
  const warnings: string[] = []
  let src = source.replace(/\r\n?/g, '\n')
  if (src.length > MAX_LATEX_LENGTH) {
    src = src.slice(0, MAX_LATEX_LENGTH)
    warnings.push(`LaTeX source was truncated to ${MAX_LATEX_LENGTH} characters`)
  }

  const removed = new Set<string>()
  const text: Ctx = { mode: 'text', removed }
  const html: Ctx = { mode: 'html', removed }

  const plain = (raw: string | null) => (raw === null ? '' : tidyText(render(raw, text)).replace(/\s*\n\s*/g, ' '))
  const title = plain(findArgument(src, 'title'))
  const author = plain(findArgument(src, 'author'))
  const subtitle = plain(findArgument(src, 'subtitle'))

  const begin = src.indexOf('\\begin{document}')
  let body = begin === -1 ? src : src.slice(begin + '\\begin{document}'.length)
  const end = body.lastIndexOf('\\end{document}')
  if (end !== -1) body = body.slice(0, end)

  let heads = headingStarts(body, 'chapter')
  const chapterName = heads.length > 0 ? 'chapter' : 'section'
  if (chapterName === 'section') heads = headingStarts(body, 'section')

  const chapters: ParsedLatex['chapters'] = []
  const htmlParts: string[] = []

  const addChapter = (chTitle: string, raw: string) => {
    const content = tidyText(render(raw, text))
    chapters.push({ id: String(chapters.length + 1), title: chTitle, content })
    htmlParts.push(`<h2>${escapeHtml(chTitle)}</h2>\n${wrapParagraphs(render(raw, html))}`)
  }

  if (heads.length === 0) {
    if (tidyText(render(body, text))) addChapter('Chapter 1', body)
  } else {
    const intro = body.slice(0, heads[0].index)
    if (tidyText(render(intro, text))) addChapter('Preface', intro)
    heads.forEach((h, n) => {
      const chEnd = n + 1 < heads.length ? heads[n + 1].index : body.length
      addChapter(plain(h.title) || `Chapter ${chapters.length + 1}`, body.slice(h.titleEnd, chEnd))
    })
  }

  for (const name of Array.from(removed).sort()) {
    warnings.push(`Removed unsupported or unsafe command \\${name}`)
  }

  const header = [
    title ? `<h1>${escapeHtml(title)}</h1>` : '',
    subtitle ? `<p><em>${escapeHtml(subtitle)}</em></p>` : '',
    author ? `<p>${escapeHtml(author)}</p>` : '',
  ].filter(Boolean)

  return {
    title,
    author,
    subtitle,
    chapters,
    html: [...header, ...htmlParts].join('\n'),
    warnings,
  }
}

/** Convenience wrapper: sanitised HTML preview of a LaTeX document. */
export function latexToHtml(source: string): string {
  return parseLatex(source).html
}

/** Sample document shown as the starting point in the builder. */
export const LATEX_SAMPLE = `\\title{The Guide to Gardening}
\\author{Your Name}
\\subtitle{A beginner's handbook}

\\begin{document}
\\maketitle

\\chapter{Getting Started}
Every garden begins with a \\textbf{plan}. Choose a \\textit{sunny} spot.

\\begin{itemize}
  \\item Test the soil
  \\item Pick your plants
\\end{itemize}

\\chapter{Daily Care}
Water early in the morning. Prices start at 5\\% off.
\\end{document}
`

// ----- Chapter text to typeset HTML -----
// Chapter content is plain text with a few light markers:
//   "- " or "* " at line start   -> bulleted list (<ul>)
//   "1. " or "1) " at line start -> numbered list (<ol>)
//   "## " / "### " at line start -> section / subsection heading (<h3> / <h4>)
//   **bold** and *italic*        -> <strong> / <em>
// Everything else is grouped into paragraphs; single line breaks are kept.
// The output is XHTML-safe (used for EPUB too): every tag is closed and all text is escaped.

const BULLET_LINE = /^\s*[-*\u2022]\s+(.*)$/
const NUMBER_LINE = /^\s*(\d{1,4})[.)]\s+(.*)$/
const HEADING_LINE = /^(#{2,3})\s+(.+)$/
// Characters that are not allowed in XML 1.0 documents (EPUB XHTML would be invalid)
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g

type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'ul' | 'ol'; items: string[]; start: number }
  | { kind: 'h'; level: 3 | 4; text: string }

/** Removes characters that are invalid in XML/XHTML. */
export function stripInvalidXml(text: string): string {
  return text.replace(XML_INVALID, '')
}

/** Escapes text, then applies **bold** and *italic* markers. */
function inline(text: string): string {
  return escapeHtml(stripInvalidXml(text))
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![*\w])/g, '$1<em>$2</em>')
}

/** Converts plain chapter text to escaped HTML with paragraphs, lists and headings. */
export function contentToHtml(text: string): string {
  const blocks: Block[] = []
  let current: Block | null = null
  const flush = () => {
    if (current) blocks.push(current)
    current = null
  }

  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      flush()
      continue
    }
    const heading = HEADING_LINE.exec(line.trim())
    if (heading) {
      flush()
      blocks.push({ kind: 'h', level: heading[1].length === 2 ? 3 : 4, text: heading[2].trim() })
      continue
    }
    const bullet = BULLET_LINE.exec(line)
    const number = bullet ? null : NUMBER_LINE.exec(line)
    if (bullet || number) {
      const kind = bullet ? 'ul' : 'ol'
      const item = bullet ? bullet[1] : number![2]
      const cur = current as Block | null
      if (cur && cur.kind === kind) {
        cur.items.push(item)
      } else {
        flush()
        current = { kind, items: [item], start: number ? Number(number[1]) : 1 }
      }
      continue
    }
    const cur = current as Block | null
    if (cur && cur.kind === 'p') {
      cur.lines.push(line.trim())
    } else if (cur && cur.kind !== 'h' && /^\s{2,}/.test(raw)) {
      // indented continuation of the previous list item
      cur.items[cur.items.length - 1] += ' ' + line.trim()
    } else {
      flush()
      current = { kind: 'p', lines: [line.trim()] }
    }
  }
  flush()

  return blocks
    .map((b) => {
      if (b.kind === 'p') return `<p>${b.lines.map(inline).join('<br/>')}</p>`
      if (b.kind === 'h') return `<h${b.level} class="section-heading">${inline(b.text)}</h${b.level}>`
      const start = b.kind === 'ol' && b.start !== 1 ? ` start="${b.start}"` : ''
      return `<${b.kind}${start}>${b.items.map((it) => `<li>${inline(it.trim())}</li>`).join('')}</${b.kind}>`
    })
    .join('\n')
}
