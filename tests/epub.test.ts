// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildEpub, downloadName } from '@/lib/ebook/epub'
import { buildHtml } from '@/lib/ebook/html'
import { createZip, readZip } from '@/lib/ebook/zip'
import type { CompileInput } from '@/lib/compile-validate'

const book: CompileInput = {
  title: 'The <Test> & "Book"',
  author: "Ann O'Hara",
  subtitle: 'A subtitle',
  templateId: 'classic-novel',
  chapters: [
    { id: 'a', title: 'Beginnings', content: 'First paragraph with **bold** and *italic*.\n\n## A section\n\n- one\n- two\n\n1. first\n2. second' },
    { id: 'b', title: '', content: 'Control \u0001 chars <script>alert(1)</script> are removed or escaped.' },
    { id: 'c', title: 'Ünïcödé 章', content: 'Text' },
  ],
}

/** Tiny XML well-formedness check: every tag closes in order, no stray "<" or "&". */
function assertWellFormed(xml: string, name: string) {
  const body = xml.replace(/<\?xml[^>]*\?>/, '').replace(/<!DOCTYPE[^>]*>/, '')
  const stack: string[] = []
  const tagRe = /<(\/)?([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/)?>/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(body))) {
    const text = body.slice(last, m.index)
    expect(text, `${name}: raw "<" in text`).not.toMatch(/</)
    expect(text, `${name}: bare "&" in text`).not.toMatch(/&(?!(amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);)/)
    last = tagRe.lastIndex
    const [, closing, tag, , selfClosing] = m
    if (selfClosing) continue
    if (closing) expect(stack.pop(), `${name}: </${tag}> closes the wrong element`).toBe(tag)
    else stack.push(tag)
  }
  expect(body.slice(last).trim(), `${name}: trailing content`).toBe('')
  expect(stack, `${name}: unclosed elements`).toEqual([])
}

describe('zip writer', () => {
  it('round-trips stored and deflated entries with valid CRCs', () => {
    const zip = createZip([
      { name: 'a.txt', data: 'hello', store: true },
      { name: 'dir/b.txt', data: 'x'.repeat(10_000) },
    ])
    const entries = readZip(zip)
    expect(entries.map((e) => e.name)).toEqual(['a.txt', 'dir/b.txt'])
    expect(entries[0].method).toBe(0)
    expect(entries[1].method).toBe(8)
    expect(entries[1].data.toString()).toBe('x'.repeat(10_000))
    expect(zip.length).toBeLessThan(10_000)
  })

  it('rejects path traversal and duplicate names', () => {
    expect(() => createZip([{ name: '../evil', data: 'x' }])).toThrow()
    expect(() => createZip([{ name: '/abs', data: 'x' }])).toThrow()
    expect(() => createZip([{ name: 'a', data: 'x' }, { name: 'a', data: 'y' }])).toThrow()
  })
})

describe('EPUB 3 export', () => {
  const file = buildEpub(book, { identifier: '123e4567-e89b-12d3-a456-426614174000', modified: new Date('2026-01-02T03:04:05Z') })
  const entries = readZip(file)
  const get = (name: string) => {
    const e = entries.find((x) => x.name === name)
    expect(e, `missing ${name}`).toBeTruthy()
    return e!.data.toString('utf8')
  }

  it('starts with an uncompressed mimetype entry without extra field (OCF)', () => {
    expect(entries[0].name).toBe('mimetype')
    expect(entries[0].method).toBe(0)
    expect(entries[0].extraLength).toBe(0)
    expect(entries[0].localHeaderOffset).toBe(0)
    expect(entries[0].data.toString()).toBe('application/epub+zip')
    // The literal string sits at byte 38, which is how readers sniff EPUB files
    expect(file.subarray(38, 58).toString()).toBe('application/epub+zip')
  })

  it('has container.xml pointing at the package document', () => {
    const container = get('META-INF/container.xml')
    expect(container).toContain('full-path="OEBPS/content.opf"')
    expect(container).toContain('media-type="application/oebps-package+xml"')
  })

  it('declares every file in the manifest and every chapter in the spine', () => {
    const opf = get('OEBPS/content.opf')
    expect(opf).toContain('version="3.0"')
    expect(opf).toContain('<dc:identifier id="book-id">urn:uuid:123e4567-e89b-12d3-a456-426614174000</dc:identifier>')
    expect(opf).toContain('<dc:title>The &lt;Test&gt; &amp; &quot;Book&quot;</dc:title>')
    expect(opf).toContain('<dc:language>en</dc:language>')
    expect(opf).toContain('<meta property="dcterms:modified">2026-01-02T03:04:05Z</meta>')
    expect(opf).toContain('properties="nav"')
    const hrefs = [...opf.matchAll(/href="([^"]+)"/g)].map((m) => `OEBPS/${m[1]}`)
    const files = entries.map((e) => e.name).filter((n) => n.startsWith('OEBPS/') && n !== 'OEBPS/content.opf')
    expect(hrefs.sort()).toEqual(files.sort())
    for (let i = 1; i <= 3; i++) expect(opf).toContain(`<itemref idref="chapter-${i}"/>`)
  })

  it('has a navigation document listing every chapter', () => {
    const nav = get('OEBPS/nav.xhtml')
    expect(nav).toContain('epub:type="toc"')
    expect(nav).toContain('<a href="chapter-1.xhtml">Beginnings</a>')
    expect(nav).toContain('<a href="chapter-2.xhtml">Chapter 2</a>')
    expect(nav).toContain('Ünïcödé 章')
  })

  it('produces well-formed XHTML with escaped content and formatting', () => {
    for (const e of entries) {
      if (/\.(xhtml|opf|ncx|xml)$/.test(e.name)) assertWellFormed(e.data.toString('utf8'), e.name)
    }
    const ch1 = get('OEBPS/chapter-1.xhtml')
    expect(ch1).toContain('<strong>bold</strong>')
    expect(ch1).toContain('<em>italic</em>')
    expect(ch1).toContain('<h3 class="section-heading">A section</h3>')
    expect(ch1).toContain('<ul><li>one</li><li>two</li></ul>')
    const ch2 = get('OEBPS/chapter-2.xhtml')
    expect(ch2).not.toContain('<script')
    expect(ch2).toContain('&lt;script&gt;')
    expect(ch2).not.toMatch(/\u0001/)
  })

  it('references no remote resources', () => {
    for (const e of entries) expect(e.data.toString('utf8')).not.toMatch(/https?:\/\/(?!www\.(w3|idpf|daisy)\.org|purl\.org)/)
  })

  it('passes epubcheck when EPUBCHECK_JAR is set', () => {
    const jar = process.env.EPUBCHECK_JAR
    if (!jar || !fs.existsSync(jar)) return
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'epub-')), 'book.epub')
    fs.writeFileSync(out, file)
    const report = execFileSync('java', ['-jar', jar, out], { encoding: 'utf8' })
    expect(report).toMatch(/No errors or warnings detected/)
  })
})

describe('print-ready HTML', () => {
  const html = buildHtml(book)
  it('has a title, page size and page breaks for printing', () => {
    expect(html).toContain('<title>The &lt;Test&gt; &amp; &quot;Book&quot;</title>')
    expect(html).toMatch(/@page\{\s*size:6in 9in/)
    expect(html).toContain('break-after:page')
    // Long chapters must flow across pages in print, not be clipped
    expect(html).toMatch(/@media print\{[\s\S]*overflow:visible/)
  })
  it('escapes user text', () => {
    expect(html).not.toContain('<script>alert(1)</script>')
  })
})

describe('download names', () => {
  it('slugs titles and never returns path characters', () => {
    expect(downloadName('My Book: Part 1', 'epub')).toBe('my-book-part-1.epub')
    expect(downloadName('../../etc/passwd', 'html')).toBe('etcpasswd.html')
    expect(downloadName('章', 'epub')).toBe('ebook.epub')
    expect(downloadName('"quoted"\r\nheader', 'html')).toBe('quoted-header.html')
  })
})
