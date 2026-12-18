// @vitest-environment node
// Run with `pnpm test:rules` (starts the Firestore emulator, needs Java).
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import fs from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, type Firestore } from 'firebase/firestore'

let env: RulesTestEnvironment

const baseTemplate = (creatorId: string, extra: Record<string, unknown> = {}) => ({
  creatorId,
  isPublished: false,
  usageCount: 0,
  revenuePercentage: 10,
  fonts: { heading: 'Georgia', body: 'Arial' },
  accentColor: '#112233',
  ...extra,
})

const baseUser = (uid: string, extra: Record<string, unknown> = {}) => ({
  uid,
  accountType: 'free',
  tier: 'standard',
  totalEarnings: 0,
  displayName: 'Test',
  ...extra,
})

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-ebook-rules',
    firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
  })
})

afterAll(async () => {
  await env?.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
})

const seed = (fn: (db: Firestore) => Promise<void>) =>
  env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore() as unknown as Firestore))

describe('users', () => {
  it('lets owner create a free profile and blocks self-promotion', async () => {
    const db = env.authenticatedContext('alice').firestore()
    await assertSucceeds(setDoc(doc(db, 'users/alice'), baseUser('alice')))
    await assertFails(setDoc(doc(db, 'users/alice'), baseUser('alice', { accountType: 'premium' })))
    await assertFails(setDoc(doc(db, 'users/alice'), baseUser('alice', { totalEarnings: 100 })))
  })

  it('blocks reading another profile and changing accountType', async () => {
    await seed((db) => setDoc(doc(db, 'users/alice'), baseUser('alice')))
    await assertFails(getDoc(doc(env.authenticatedContext('bob').firestore(), 'users/alice')))
    const alice = env.authenticatedContext('alice').firestore()
    await assertSucceeds(updateDoc(doc(alice, 'users/alice'), { displayName: 'New' }))
    await assertFails(updateDoc(doc(alice, 'users/alice'), { accountType: 'premium' }))
    await assertFails(deleteDoc(doc(alice, 'users/alice')))
  })

  it('denies unauthenticated access', async () => {
    await seed((db) => setDoc(doc(db, 'users/alice'), baseUser('alice')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/alice')))
  })
})

describe('userProjects', () => {
  it('is private to the owner', async () => {
    await seed((db) => setDoc(doc(db, 'userProjects/p1'), { userId: 'alice', templateId: 't' }))
    await assertSucceeds(getDoc(doc(env.authenticatedContext('alice').firestore(), 'userProjects/p1')))
    await assertFails(getDoc(doc(env.authenticatedContext('bob').firestore(), 'userProjects/p1')))
    await assertFails(setDoc(doc(env.authenticatedContext('bob').firestore(), 'userProjects/p2'), { userId: 'alice' }))
    await assertFails(deleteDoc(doc(env.authenticatedContext('bob').firestore(), 'userProjects/p1')))
  })
})

describe('templates', () => {
  it('allows creating an unpublished template within limits', async () => {
    const db = env.authenticatedContext('alice').firestore()
    await assertSucceeds(setDoc(doc(db, 'templates/t1'), baseTemplate('alice')))
    await assertFails(setDoc(doc(db, 'templates/t2'), baseTemplate('alice', { revenuePercentage: 71 })))
    await assertFails(setDoc(doc(db, 'templates/t3'), baseTemplate('alice', { isPublished: true })))
    await assertFails(setDoc(doc(db, 'templates/t4'), baseTemplate('alice', { usageCount: 5 })))
    await assertFails(setDoc(doc(db, 'templates/t5'), baseTemplate('bob')))
  })

  it('rejects unsafe style values', async () => {
    const db = env.authenticatedContext('alice').firestore()
    await assertFails(setDoc(doc(db, 'templates/t1'), baseTemplate('alice', { accentColor: 'red; background:url(x)' })))
    await assertFails(setDoc(doc(db, 'templates/t1'), baseTemplate('alice', { fonts: { heading: 'a;b', body: 'Arial' } })))
  })

  it('requires premium for ai-sourced templates', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'users/alice'), baseUser('alice'))
      await setDoc(doc(db, 'users/carol'), baseUser('carol', { accountType: 'premium' }))
    })
    await assertFails(setDoc(doc(env.authenticatedContext('alice').firestore(), 'templates/t1'), baseTemplate('alice', { source: 'ai' })))
    await assertSucceeds(setDoc(doc(env.authenticatedContext('carol').firestore(), 'templates/t2'), baseTemplate('carol', { source: 'ai' })))
  })

  it('hides unpublished templates from others', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'templates/draft'), baseTemplate('alice'))
      await setDoc(doc(db, 'templates/pub'), baseTemplate('alice', { isPublished: true }))
    })
    const bob = env.authenticatedContext('bob').firestore()
    await assertFails(getDoc(doc(bob, 'templates/draft')))
    await assertSucceeds(getDoc(doc(bob, 'templates/pub')))
    await assertSucceeds(getDoc(doc(env.authenticatedContext('alice').firestore(), 'templates/draft')))
  })

  it('keeps creatorId and usageCount immutable for creator edits', async () => {
    await seed((db) => setDoc(doc(db, 'templates/t1'), baseTemplate('alice')))
    const alice = env.authenticatedContext('alice').firestore()
    await assertSucceeds(updateDoc(doc(alice, 'templates/t1'), { name: 'x' }))
    await assertFails(updateDoc(doc(alice, 'templates/t1'), { usageCount: 99 }))
    await assertFails(updateDoc(doc(alice, 'templates/t1'), { creatorId: 'bob' }))
  })

  it('only deletes unpublished templates, by the creator', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'templates/draft'), baseTemplate('alice'))
      await setDoc(doc(db, 'templates/pub'), baseTemplate('alice', { isPublished: true }))
    })
    const alice = env.authenticatedContext('alice').firestore()
    await assertFails(deleteDoc(doc(alice, 'templates/pub')))
    await assertFails(deleteDoc(doc(env.authenticatedContext('bob').firestore(), 'templates/draft')))
    await assertSucceeds(deleteDoc(doc(alice, 'templates/draft')))
  })
})

describe('usage counter', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'templates/pub'), baseTemplate('alice', { isPublished: true }))
      await setDoc(doc(db, 'userProjects/p1'), { userId: 'bob', templateId: 'pub' })
    })
  })

  it('allows +1 only together with the usage log', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    const batch = writeBatch(bob)
    batch.update(doc(bob, 'templates/pub'), { usageCount: 1, lastUsageProjectId: 'p1' })
    batch.set(doc(bob, 'templates/pub/usage/bob_p1'), {
      userId: 'bob', templateId: 'pub', creatorId: 'alice', projectId: 'p1',
    })
    await assertSucceeds(batch.commit())
  })

  it('rejects a bump without a log, or bumping by more than 1', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    await assertFails(updateDoc(doc(bob, 'templates/pub'), { usageCount: 1, lastUsageProjectId: 'p1' }))
    const batch = writeBatch(bob)
    batch.update(doc(bob, 'templates/pub'), { usageCount: 5, lastUsageProjectId: 'p1' })
    batch.set(doc(bob, 'templates/pub/usage/bob_p1'), {
      userId: 'bob', templateId: 'pub', creatorId: 'alice', projectId: 'p1',
    })
    await assertFails(batch.commit())
  })

  it('does not let creators count their own usage', async () => {
    await seed((db) => setDoc(doc(db, 'userProjects/p2'), { userId: 'alice', templateId: 'pub' }))
    const alice = env.authenticatedContext('alice').firestore()
    await assertFails(setDoc(doc(alice, 'templates/pub/usage/alice_p2'), {
      userId: 'alice', templateId: 'pub', creatorId: 'alice', projectId: 'p2',
    }))
  })

  it('makes usage logs immutable', async () => {
    await seed((db) => setDoc(doc(db, 'templates/pub/usage/bob_p1'), { userId: 'bob', creatorId: 'alice' }))
    const bob = env.authenticatedContext('bob').firestore()
    await assertFails(deleteDoc(doc(bob, 'templates/pub/usage/bob_p1')))
    await assertFails(updateDoc(doc(bob, 'templates/pub/usage/bob_p1'), { userId: 'x' }))
  })
})

describe('suggestions', () => {
  const suggestion = (extra: Record<string, unknown> = {}) => ({
    suggestedBy: 'bob', templateId: 'pub', creatorId: 'alice', status: 'pending', ...extra,
  })

  beforeEach(async () => {
    await seed((db) => setDoc(doc(db, 'templates/pub'), baseTemplate('alice', { isPublished: true })))
  })

  it('lets others suggest but not the creator', async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext('bob').firestore(), 'templates/pub/suggestions/s1'), suggestion()))
    await assertFails(setDoc(doc(env.authenticatedContext('alice').firestore(), 'templates/pub/suggestions/s2'),
      suggestion({ suggestedBy: 'alice' })))
    await assertFails(setDoc(doc(env.authenticatedContext('bob').firestore(), 'templates/pub/suggestions/s3'),
      suggestion({ status: 'approved' })))
  })

  it('lets only the creator resolve, changing only status and resolvedAt', async () => {
    await seed((db) => setDoc(doc(db, 'templates/pub/suggestions/s1'), suggestion()))
    await assertFails(updateDoc(doc(env.authenticatedContext('bob').firestore(), 'templates/pub/suggestions/s1'), { status: 'approved' }))
    const alice = env.authenticatedContext('alice').firestore()
    await assertFails(updateDoc(doc(alice, 'templates/pub/suggestions/s1'), { status: 'approved', suggestedBy: 'alice' }))
    await assertSucceeds(updateDoc(doc(alice, 'templates/pub/suggestions/s1'), { status: 'approved', resolvedAt: 1 }))
  })

  it('lets the suggester withdraw only while pending', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'templates/pub/suggestions/s1'), suggestion())
      await setDoc(doc(db, 'templates/pub/suggestions/s2'), suggestion({ status: 'approved' }))
    })
    const bob = env.authenticatedContext('bob').firestore()
    await assertSucceeds(deleteDoc(doc(bob, 'templates/pub/suggestions/s1')))
    await assertFails(deleteDoc(doc(bob, 'templates/pub/suggestions/s2')))
  })
})

describe('revenue', () => {
  it('is readable by the creator and never writable', async () => {
    await seed((db) => setDoc(doc(db, 'revenue/r1'), { creatorId: 'alice', amount: 1 }))
    const alice = env.authenticatedContext('alice').firestore()
    await assertSucceeds(getDoc(doc(alice, 'revenue/r1')))
    await assertFails(getDoc(doc(env.authenticatedContext('bob').firestore(), 'revenue/r1')))
    await assertFails(setDoc(doc(alice, 'revenue/r2'), { creatorId: 'alice', amount: 1000 }))
  })
})
