import { beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'

const getTemplate = vi.fn()
vi.mock('../lib/firestore', () => ({
  getTemplate: (...a: unknown[]) => getTemplate(...a),
  createUserProject: vi.fn(),
}))

import { repairChapters, resolveProjectTemplate } from '../lib/template-source'

beforeEach(() => {
  getTemplate.mockReset()
})

describe('repairChapters (loading existing projects and drafts)', () => {
  it('repairs duplicate and blank ids and reports the change', () => {
    const { chapters, changed } = repairChapters([
      { id: '1', title: 'A', content: 'a' },
      { id: '1', title: 'B', content: 'b' },
      { id: '', title: 'C', content: 'c' },
    ])
    expect(changed).toBe(true)
    expect(new Set(chapters.map((c) => c.id)).size).toBe(3)
    expect(chapters.every((c) => c.id.trim() !== '')).toBe(true)
    expect(chapters.map((c) => c.title)).toEqual(['A', 'B', 'C'])
  })

  it('leaves healthy chapters untouched', () => {
    const input = [{ id: '1', title: 'A', content: 'a' }, { id: '2', title: 'B', content: 'b' }]
    expect(repairChapters(input)).toEqual({ chapters: input, changed: false })
  })

  it('adds a chapter when an old project has none', () => {
    const r = repairChapters(undefined)
    expect(r.changed).toBe(true)
    expect(r.chapters).toHaveLength(1)
  })
})

describe('editor applies repairs on load', () => {
  const src = fs.readFileSync('app/editor/page.tsx', 'utf8')
  it('repairs project and draft chapters and persists the fix', () => {
    expect(src).toContain('repairChapters(project.chapters)')
    expect(src).toContain('repairChapters(draft.chapters)')
    expect(src).toMatch(/updateUserProject\(project\.id, \{ chapters: repaired\.chapters \}\)/)
    expect(src).toMatch(/saveUserDraft\(user\.uid, book\)/)
  })

  it('shows the autosave indicator below the sm breakpoint', () => {
    const line = src.split('\n').find((l) => l.includes('data-testid="autosave-indicator"'))
    expect(line).toBeDefined()
    expect(line).not.toMatch(/(^|[\s"])hidden(\s|")/)
  })
})

describe('template deleted after project creation', () => {
  const savedStyle = {
    fonts: { heading: 'Georgia, serif', body: 'Georgia, serif' },
    accentColor: '#123456',
    coverStyle: 'classic' as const,
  }
  const deletedId = 'AbCdEfGhIjKlMnOpQrSt'

  it('falls back to the style saved on the project', async () => {
    getTemplate.mockResolvedValue(null)
    const r = await resolveProjectTemplate(deletedId, savedStyle)
    expect(getTemplate).toHaveBeenCalledWith(deletedId)
    expect(r).toMatchObject({ id: deletedId, template: null, style: savedStyle, source: 'user' })
  })

  it('returns null (default styling) when nothing was saved, without throwing', async () => {
    getTemplate.mockResolvedValue(null)
    await expect(resolveProjectTemplate(deletedId)).resolves.toBeNull()
  })

  it('treats a lookup error (permission denied on a removed template) as deleted', async () => {
    getTemplate.mockRejectedValue(new Error('permission-denied'))
    await expect(resolveProjectTemplate(deletedId, savedStyle)).resolves.toMatchObject({ template: null, style: savedStyle })
  })

  it('still resolves built-in templates without a lookup', async () => {
    const r = await resolveProjectTemplate('classic-novel')
    expect(r?.template).not.toBeNull()
    expect(getTemplate).not.toHaveBeenCalled()
  })
})
