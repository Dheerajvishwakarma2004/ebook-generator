import { describe, expect, it } from 'vitest'
import { parseLatex, latexToHtml, LATEX_SAMPLE, contentToHtml } from '../lib/latex'
import { POST } from '../app/api/compile-ebook/route'
import { templates } from '../lib/templates'
import type { NextRequest } from 'next/server'

describe('parseLatex', () => {
  it('extracts title, author and chapters from the sample', () => {
    const r = parseLatex(LATEX_SAMPLE)
    expect(r.title).toBe('The Guide to Gardening')
    expect(r.author).toBe('Your Name')
    expect(r.subtitle).toBe("A beginner's handbook")
    expect(r.chapters.map((c) => c.title)).toEqual(['Getting Started', 'Daily Care'])
    expect(r.chapters[0].content).toContain('Every garden begins with a plan.')
    expect(r.chapters[0].content).toContain('- Test the soil')
    expect(r.chapters[1].content).toContain('5% off')
    expect(r.warnings).toEqual([])
  })

  it('converts formatting and lists to HTML', () => {
    const html = latexToHtml('\\chapter{A}\nSome \\textbf{bold} and \\emph{it}.\n\\begin{enumerate}\\item one \\item two\\end{enumerate}')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<em>it</em>')
    expect(html).toContain('<ol><li>one</li><li>two</li></ol>')
  })

  it('uses sections as chapters when there are no chapters', () => {
    const r = parseLatex('\\section{One}\nabc\n\\section{Two}\ndef')
    expect(r.chapters.map((c) => c.title)).toEqual(['One', 'Two'])
  })

  it('removes dangerous commands and reports them', () => {
    const src = '\\chapter{X}\nHello \\input{/etc/passwd} world \\immediate\\write18{rm -rf {/}} end \\usepackage{evil} \\def\\a{b} \\include{secret}'
    const r = parseLatex(src)
    const content = r.chapters[0].content
    expect(content).toBe('Hello world end')
    expect(content).not.toContain('passwd')
    expect(content).not.toContain('rm -rf')
    expect(r.html).not.toContain('passwd')
    expect(r.warnings.join(' ')).toContain('\\input')
    expect(r.warnings.join(' ')).toContain('\\write')
    expect(r.warnings.join(' ')).toContain('\\include')
    expect(r.warnings.join(' ')).toContain('\\def')
  })

  it('escapes HTML in the preview', () => {
    const html = latexToHtml('\\chapter{<script>alert(1)</script>}\n<img src=x onerror=alert(1)> & more')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img')
    expect(html).toContain('&amp; more')
  })

  it('ignores commented text and handles escaped characters', () => {
    const r = parseLatex('\\chapter{T}\nvisible % hidden\nCost: 5\\$ and 10\\%')
    expect(r.chapters[0].content).toContain('visible')
    expect(r.chapters[0].content).not.toContain('hidden')
    expect(r.chapters[0].content).toContain('5$ and 10%')
  })

  it('handles empty and malformed input without throwing', () => {
    expect(parseLatex('').chapters).toEqual([])
    expect(() => parseLatex('\\chapter{unclosed')).not.toThrow()
    expect(() => parseLatex('\\begin{itemize} \\item x')).not.toThrow()
  })
})

describe('malformed environment names', () => {
  it('does not throw on regex metacharacters', () => {
    for (const name of ['a(', 'a+', 'a|b', 'a[', 'a\\', '.*']) {
      expect(() => parseLatex(`\\begin{${name}}x\\end{${name}}`)).not.toThrow()
    }
  })
})

describe('contentToHtml lists', () => {
  it('turns "- " and "* " lines into an itemize list', () => {
    expect(contentToHtml('Intro:\n- one\n* two')).toBe('<p>Intro:</p>\n<ul><li>one</li><li>two</li></ul>')
  })

  it('turns "1. " lines into an enumerate list and keeps the start number', () => {
    expect(contentToHtml('1. first\n2. second')).toBe('<ol><li>first</li><li>second</li></ol>')
    expect(contentToHtml('3) third\n4) fourth')).toBe('<ol start="3"><li>third</li><li>fourth</li></ol>')
  })

  it('keeps paragraphs, line breaks and escapes HTML', () => {
    expect(contentToHtml('a\nb\n\n<script>x</script>')).toBe('<p>a<br/>b</p>\n<p>&lt;script&gt;x&lt;/script&gt;</p>')
    expect(contentToHtml('- <b>x</b>')).toBe('<ul><li>&lt;b&gt;x&lt;/b&gt;</li></ul>')
  })

  it('does not treat hyphenated words or negative numbers as list items', () => {
    expect(contentToHtml('-5 degrees\nwell-known')).toBe('<p>-5 degrees<br/>well-known</p>')
  })
})

describe('compile route renders lists for every template', () => {
  const content = 'Steps:\n- Preheat\n* Mix\n\n1. Bake\n2. Serve'
  const compile = async (templateId: string) => {
    const req = new Request('http://localhost/api/compile-ebook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'T', author: 'A', templateId, chapters: [{ id: '1', title: 'C', content }] }),
    })
    const res = await POST(req as unknown as NextRequest)
    return ((await res.json()) as { html: string }).html
  }

  for (const id of ['cookbook', 'self-help-workbook', 'study-guide', 'whitepaper', ...templates.map((t) => t.id)]) {
    it(`renders itemize and enumerate for ${id}`, async () => {
      const html = await compile(id)
      expect(html).toContain('<ul><li>Preheat</li><li>Mix</li></ul>')
      expect(html).toContain('<ol><li>Bake</li><li>Serve</li></ol>')
      expect(html).not.toContain('- Preheat')
    })
  }

  it('renders the built-in sample lists (cookbook ingredients, study guide key terms)', async () => {
    for (const id of ['cookbook', 'study-guide', 'whitepaper']) {
      const tpl = templates.find((t) => t.id === id)!
      const html = contentToHtml(tpl.defaultContent.chapters.map((c) => c.content).join('\n\n'))
      expect(html).toContain('<ul><li>')
      expect(html).not.toMatch(/<p>[^<]*- /)
    }
  })
})
