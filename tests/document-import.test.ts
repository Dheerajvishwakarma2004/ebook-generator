import { describe, expect, it } from 'vitest'
import { importDocument, isAcceptedFile } from '../lib/document-import'

describe('importDocument', () => {
  it('reads a markdown document with one H1 and H2 chapters', () => {
    const r = importDocument('# My Book\n\nby Jane Doe\n\n## First\nHello **world**.\n\n## Second\n- a\n* b\n')
    expect(r.title).toBe('My Book')
    expect(r.author).toBe('Jane Doe')
    expect(r.chapters.map((c) => c.title)).toEqual(['First', 'Second'])
    expect(r.chapters[0].content).toBe('Hello world.')
    expect(r.chapters[1].content).toBe('- a\n- b')
  })

  it('detects "Chapter N" headings in plain text', () => {
    const r = importDocument('The Long Road\nAuthor: Sam\n\nChapter 1: Start\nIt began.\n\nChapter 2: Middle\nIt went on.\n')
    expect(r.title).toBe('The Long Road')
    expect(r.author).toBe('Sam')
    expect(r.chapters).toHaveLength(2)
    expect(r.chapters[1].title).toBe('Chapter 2: Middle')
    expect(r.chapters[1].content).toBe('It went on.')
  })

  it('splits unstructured text into parts and warns', () => {
    const para = 'word '.repeat(200)
    const r = importDocument('Notes\n\n' + Array(8).fill(para).join('\n\n'))
    expect(r.chapters.length).toBeGreaterThan(1)
    expect(r.chapters[0].title).toBe('Part 1')
    expect(r.warnings.join(' ')).toContain('No headings')
  })

  it('suggests a technical style for code-heavy text', () => {
    const r = importDocument('# API Guide\n\n## Install\nInstall the server and run the command. The API endpoint returns a function result.\n\n```\nnpm i\n```\n')
    expect(r.style.coverStyle).toBe('technical')
    expect(r.chapters[0].content).not.toContain('```')
  })

  it('handles empty input and CRLF', () => {
    expect(importDocument('').chapters).toHaveLength(1)
    expect(importDocument('# T\r\n\r\n## A\r\nx\r\n').chapters[0].content).toBe('x')
  })

  it('accepts only text-like files', () => {
    expect(isAcceptedFile('a.TXT')).toBe(true)
    expect(isAcceptedFile('a.md')).toBe(true)
    expect(isAcceptedFile('a.docx')).toBe(false)
  })
})
