// Checks that every Firestore query in the client needs only indexes that exist in
// firestore.indexes.json (the emulator does not enforce indexes, production does).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

const src = fs.readFileSync('lib/backend/firebase/data.ts', 'utf8')
const indexes = JSON.parse(fs.readFileSync('firestore.indexes.json', 'utf8')) as {
  indexes: Array<{ collectionGroup: string; queryScope: string; fields: Array<{ fieldPath: string; order?: string }> }>
  fieldOverrides: Array<{ collectionGroup: string; fieldPath: string; indexes: Array<{ queryScope: string }> }>
}

describe('firestore indexes match the client queries', () => {
  it('has the composite index for the library query (isPublished ==, usageCount desc)', () => {
    expect(src).toMatch(/where\('isPublished', '==', true\),\s*orderBy\('usageCount', 'desc'\)/)
    const hit = indexes.indexes.find(
      (i) =>
        i.collectionGroup === 'templates' &&
        i.queryScope === 'COLLECTION' &&
        i.fields[0]?.fieldPath === 'isPublished' &&
        i.fields[1]?.fieldPath === 'usageCount' &&
        i.fields[1]?.order === 'DESCENDING'
    )
    expect(hit).toBeTruthy()
  })

  it('uses orderBy nowhere else (other queries are single equality filters)', () => {
    expect(src.match(/orderBy\(/g)?.length).toBe(1) // only the library query
  })

  it('has collection-group single-field indexes for the collectionGroup queries', () => {
    const groups = [...src.matchAll(/collectionGroup\(db, '(\w+)'\), where\('(\w+)'/g)].map((m) => [m[1], m[2]])
    expect(groups).toEqual([['suggestions', 'creatorId']])
    for (const [group, field] of [...groups, ['usage', 'creatorId']]) {
      const o = indexes.fieldOverrides.find((f) => f.collectionGroup === group && f.fieldPath === field)
      expect(o?.indexes.some((i) => i.queryScope === 'COLLECTION_GROUP'), `${group}.${field}`).toBe(true)
    }
  })
})
