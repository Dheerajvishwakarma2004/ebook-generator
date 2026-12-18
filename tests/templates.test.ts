import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { templates, accentOnDark, contrastRatio, DARK_SURFACES } from '../lib/templates'
import {
  COVER_STYLES,
  isValidColor,
  isValidFont,
  sanitizeStyle,
  validateCompileRequest,
} from '../lib/compile-validate'
import { normalizeChapters, styleOf } from '../lib/template-source'
import { POST } from '../app/api/compile-ebook/route'

const NASTY = 'Tom & Jerry 100% $5 #1 a_b {x} \\ ~ ^ <b>"q"</b> \u00e9\u00fc \u4e2d\u6587 \ud83d\ude80'

async function compile(body: unknown) {
  const req = new NextRequest('http://localhost/api/compile-ebook', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  })
  const res = await POST(req)
  return { status: res.status, json: (await res.json()) as { html?: string; error?: string } }
}

function payload(t: (typeof templates)[number]) {
  return { ...t.defaultContent, templateId: t.id }
}

describe('built-in templates', () => {
  it('has at least 12 templates with unique ids and several categories', () => {
    expect(templates.length).toBeGreaterThanOrEqual(12)
    expect(new Set(templates.map((t) => t.id)).size).toBe(templates.length)
    expect(new Set(templates.map((t) => t.category)).size).toBeGreaterThanOrEqual(8)
  })

  it.each(templates.map((t) => [t.id, t] as const))('%s has a valid style and content', (_id, t) => {
    expect(t.name.trim()).not.toBe('')
    expect(t.description.trim()).not.toBe('')
    expect(isValidColor(t.accentColor)).toBe(true)
    expect(isValidFont(t.fonts.heading)).toBe(true)
    expect(isValidFont(t.fonts.body)).toBe(true)
    expect((COVER_STYLES as readonly string[]).includes(t.coverStyle)).toBe(true)
    expect(t.accentBg).toMatch(/^from-[a-z]+-\d+ to-[a-z]+(-\d+)?$/)
    expect(t.defaultContent.title.trim()).not.toBe('')
    expect(t.defaultContent.chapters.length).toBeGreaterThan(0)
    const ids = t.defaultContent.chapters.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const c of t.defaultContent.chapters) {
      expect(c.title.trim()).not.toBe('')
      expect(c.content.trim()).not.toBe('')
    }
    // the style must survive the same validator the compile API applies to custom styles
    const r = validateCompileRequest({ ...payload(t), style: styleOf(t) })
    expect(r.ok).toBe(true)
  })

  it('validator would reject an invalid style', () => {
    const t = templates[0]
    const bad = { ...payload(t), style: { ...styleOf(t), fonts: { heading: 'x}</style>', body: 'Georgia' } } }
    expect(validateCompileRequest(bad).ok).toBe(false)
    expect(validateCompileRequest({ ...payload(t), style: { ...styleOf(t), coverStyle: 'nope' } }).ok).toBe(false)
  })

  it('templates differ from each other in style', () => {
    const sigs = new Set(templates.map((t) => [t.accentColor, t.coverStyle, t.fonts.heading, t.fonts.body].join('|')))
    expect(sigs.size).toBe(templates.length)
  })

  it.each(templates.map((t) => [t.id, t] as const))('%s compiles', async (_id, t) => {
    const { status, json } = await compile(payload(t))
    expect(status).toBe(200)
    expect(json.html).toContain(t.accentColor)
    expect(json.html).toContain(t.fonts.heading)
    expect(json.html).toContain(`cover-${t.coverStyle}`)
  })

  it('compiled output differs per template', async () => {
    const outputs = await Promise.all(templates.map(async (t) => (await compile(payload(t))).json.html))
    expect(new Set(outputs).size).toBe(templates.length)
  })

  it('escapes special characters and keeps unicode in every template', async () => {
    for (const t of templates) {
      const { status, json } = await compile({
        ...payload(t),
        title: NASTY,
        subtitle: NASTY,
        author: NASTY,
        chapters: [{ id: 'a', title: NASTY, content: `${NASTY}\n\n${NASTY}` }],
      })
      expect(status).toBe(200)
      expect(json.html).not.toContain('<b>')
      expect(json.html).toContain('Tom &amp; Jerry')
      expect(json.html).toContain('\ud83d\ude80')
      expect(json.html).toContain('\u4e2d\u6587')
    }
  })
})

describe('compile edge cases', () => {
  const t = templates[0]

  it('rejects empty chapters', async () => {
    expect((await compile({ ...payload(t), chapters: [] })).status).toBe(400)
  })

  it('accepts a missing subtitle and omits it', async () => {
    const { subtitle: _s, ...rest } = payload(t)
    void _s
    const { status, json } = await compile(rest)
    expect(status).toBe(200)
    expect(json.html).not.toContain('class="subtitle"')
  })

  it('accepts very long titles', async () => {
    const long = 'W'.repeat(200)
    const { status, json } = await compile({ ...payload(t), title: long, chapters: [{ id: '1', title: long, content: 'x' }] })
    expect(status).toBe(200)
    expect(json.html).toContain('overflow-wrap:anywhere')
  })

  it('accepts duplicate and missing chapter ids', async () => {
    const { status } = await compile({
      ...payload(t),
      chapters: [
        { id: '1', title: 'A', content: 'a' },
        { id: '1', title: 'B', content: 'b' },
        { title: 'C', content: 'c' },
      ],
    })
    expect(status).toBe(200)
  })

  it('falls back to defaults for an unknown template id', async () => {
    const { status, json } = await compile({ ...payload(t), templateId: 'deleted-template' })
    expect(status).toBe(200)
    expect(json.html).toContain('cover-classic')
  })

  it('rejects an invalid inline style but sanitizeStyle repairs it', async () => {
    const broken = { fonts: { heading: 'a;b{', body: 5 }, accentColor: 'red', coverStyle: 'wild' }
    expect((await compile({ ...payload(t), style: broken })).status).toBe(400)
    const fixed = sanitizeStyle(broken)
    expect((await compile({ ...payload(t), style: fixed })).status).toBe(200)
    expect(sanitizeStyle(undefined).coverStyle).toBe('classic')
    expect(styleOf({ ...t, accentColor: 'nope' }).accentColor).toBe('#2563EB')
  })
})

describe('normalizeChapters', () => {
  it('makes ids unique and non-empty and tolerates missing fields', () => {
    const out = normalizeChapters([{ id: '1', title: 'a' }, { id: '1', content: 'b' }, { id: ' ' }])
    expect(new Set(out.map((c) => c.id)).size).toBe(3)
    expect(out.every((c) => c.id !== '' && typeof c.title === 'string' && typeof c.content === 'string')).toBe(true)
    expect(normalizeChapters(undefined)).toEqual([])
  })
})

describe('accent contrast', () => {
  it('every template accent is readable on the dark UI (WCAG AA 4.5:1)', () => {
    for (const t of templates) {
      const accent = accentOnDark(t)
      for (const bg of DARK_SURFACES) {
        expect(contrastRatio(accent, bg), `${t.id} ${accent} on ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('keeps the print accent unchanged and readable on white pages (3:1 for headings and rules)', () => {
    const lookbook = templates.find((t) => t.id === 'portfolio-lookbook')!
    expect(lookbook.accentColor).toBe('#0F172A')
    expect(accentOnDark(lookbook)).not.toBe(lookbook.accentColor)
    for (const t of templates) {
      expect(contrastRatio(t.accentColor, '#FFFFFF'), t.id).toBeGreaterThanOrEqual(3)
    }
  })

  it('computes known WCAG ratios', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contrastRatio('#0F172A', '#141418')).toBeLessThan(1.1)
  })
})
