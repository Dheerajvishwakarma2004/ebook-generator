import { describe, expect, it } from 'vitest'
import { sanitizePatch } from '../lib/suggestion-patch'
import { validateCompileRequest } from '../lib/compile-validate'
import { cleanPositions, mergePositions } from '../lib/positions'

describe('sanitizePatch', () => {
  it('keeps valid fields and drops everything else', () => {
    const p = sanitizePatch({
      name: ' New ',
      accentColor: '#fff',
      coverStyle: 'bold',
      fonts: { heading: 'Inter, sans-serif', body: 'x;}</style>' },
      creatorId: 'evil',
      usageCount: 999,
      isPublished: true,
      tags: ['a', 'a', '', 5],
    })
    expect(p).toEqual({ name: 'New', accentColor: '#fff', coverStyle: 'bold', fonts: { heading: 'Inter, sans-serif' }, tags: ['a'] })
  })

  it('rejects bad colours and non-objects', () => {
    expect(sanitizePatch({ accentColor: 'red; background:url(x)' })).toEqual({})
    expect(sanitizePatch(null)).toEqual({})
    expect(sanitizePatch([1])).toEqual({})
  })
})

describe('positions', () => {
  it('cleans undefined values and merges user overrides over template defaults', () => {
    expect(cleanPositions({ title: { x: 10, y: undefined }, author: {} })).toEqual({ title: { x: 10 } })
    expect(mergePositions({ title: { x: 10, y: 20 } }, { title: { y: 30 } })).toEqual({ title: { x: 10, y: 30 } })
  })
})

describe('compile request positions', () => {
  const base = { title: 'T', author: 'A', chapters: [{ id: '1', title: 'C', content: 'x' }] }
  it('accepts valid positions', () => {
    const r = validateCompileRequest({ ...base, positions: { title: { x: 20, y: 30, fontSize: 30 }, 'chapter-title': { align: 'center' } } })
    expect(r.ok).toBe(true)
  })
  it('rejects unknown elements, out of range values and bad alignment', () => {
    expect(validateCompileRequest({ ...base, positions: { body: { x: 1 } } }).ok).toBe(false)
    expect(validateCompileRequest({ ...base, positions: { title: { x: 500 } } }).ok).toBe(false)
    expect(validateCompileRequest({ ...base, positions: { 'chapter-title': { align: 'justify' } } }).ok).toBe(false)
    expect(validateCompileRequest({ ...base, positions: { title: { x: '5' } } }).ok).toBe(false)
  })
})
