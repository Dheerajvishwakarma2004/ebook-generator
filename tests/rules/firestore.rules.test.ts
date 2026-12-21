// @vitest-environment node
// Run with `pnpm test:rules` (starts the Firestore emulator, needs Java).
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import fs from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'

let env: RulesTestEnvironment

const baseTemplate = (creatorId: string, extra: Record<string, unknown> = {}) => ({
  creatorId,
  isPublished: false,
  usageCount: 0,
  revenuePercentage: 30,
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
    // the share is a fixed 30% perk
    await assertFails(setDoc(doc(db, 'templates/t2'), baseTemplate('alice', { revenuePercentage: 70 })))
    await assertFails(setDoc(doc(db, 'templates/t2'), baseTemplate('alice', { revenuePercentage: 0 })))
    await assertFails(setDoc(doc(db, 'templates/t2'), baseTemplate('alice', { creatorName: 'x'.repeat(101) })))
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
    await assertFails(updateDoc(doc(alice, 'templates/t1'), { revenuePercentage: 70 }))
  })

  it('lets a legacy share stay or move to 30, nowhere else', async () => {
    await seed((db) => setDoc(doc(db, 'templates/old'), baseTemplate('alice', { revenuePercentage: 10 })))
    const alice = env.authenticatedContext('alice').firestore()
    await assertSucceeds(updateDoc(doc(alice, 'templates/old'), { name: 'kept' }))
    await assertFails(updateDoc(doc(alice, 'templates/old'), { revenuePercentage: 50 }))
    await assertSucceeds(updateDoc(doc(alice, 'templates/old'), { isPublished: true, revenuePercentage: 30 }))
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

describe('usage counter (one per user)', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'templates/pub'), baseTemplate('alice', { isPublished: true }))
      await setDoc(doc(db, 'userProjects/p1'), { userId: 'bob', templateId: 'pub' })
      await setDoc(doc(db, 'userProjects/p2'), { userId: 'bob', templateId: 'pub' })
    })
  })

  const log = (projectId: string) => ({ userId: 'bob', templateId: 'pub', creatorId: 'alice', projectId, ebookTitle: 'b', usedAt: 1 })

  it('allows +1 only together with the usage log', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    const batch = writeBatch(bob)
    batch.update(doc(bob, 'templates/pub'), { usageCount: increment(1) })
    batch.set(doc(bob, 'templates/pub/usage/bob'), log('p1'))
    await assertSucceeds(batch.commit())
  })

  it('counts a user once: a second project cannot bump again', async () => {
    await seed((db) => setDoc(doc(db, 'templates/pub/usage/bob'), log('p1')))
    const bob = env.authenticatedContext('bob').firestore()
    const batch = writeBatch(bob)
    batch.update(doc(bob, 'templates/pub'), { usageCount: increment(1) })
    batch.set(doc(bob, 'templates/pub/usage/bob'), log('p2'))
    await assertFails(batch.commit())
  })

  it('rejects a bump without a log, a bump by more than 1, or a log under another id', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    await assertFails(updateDoc(doc(bob, 'templates/pub'), { usageCount: 1 }))
    const big = writeBatch(bob)
    big.update(doc(bob, 'templates/pub'), { usageCount: 5 })
    big.set(doc(bob, 'templates/pub/usage/bob'), log('p1'))
    await assertFails(big.commit())
    await assertFails(setDoc(doc(bob, 'templates/pub/usage/bob_p1'), log('p1')))
    await assertFails(setDoc(doc(bob, 'templates/pub/usage/carol'), log('p1')))
  })

  it('requires the log to point at the user\'s own project for this template', async () => {
    await seed((db) => setDoc(doc(db, 'userProjects/other'), { userId: 'carol', templateId: 'pub' }))
    const bob = env.authenticatedContext('bob').firestore()
    await assertFails(setDoc(doc(bob, 'templates/pub/usage/bob'), log('other')))
    await assertFails(setDoc(doc(bob, 'templates/pub/usage/bob'), log('missing')))
  })

  it('does not let creators count their own usage', async () => {
    await seed((db) => setDoc(doc(db, 'userProjects/pa'), { userId: 'alice', templateId: 'pub' }))
    const alice = env.authenticatedContext('alice').firestore()
    await assertFails(setDoc(doc(alice, 'templates/pub/usage/alice'), { ...log('pa'), userId: 'alice', creatorId: 'alice' }))
  })

  it('lets a user check for their own missing log, not for others', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    const snap = await assertSucceeds(getDoc(doc(bob, 'templates/pub/usage/bob')))
    if (snap.exists()) throw new Error('log should not exist yet')
    await assertFails(getDoc(doc(bob, 'templates/pub/usage/carol')))
  })

  it('makes usage logs immutable', async () => {
    await seed((db) => setDoc(doc(db, 'templates/pub/usage/bob'), log('p1')))
    const bob = env.authenticatedContext('bob').firestore()
    await assertFails(deleteDoc(doc(bob, 'templates/pub/usage/bob')))
    await assertFails(updateDoc(doc(bob, 'templates/pub/usage/bob'), { userId: 'x' }))
  })
})

describe('suggestions', () => {
  const suggestion = (extra: Record<string, unknown> = {}) => ({
    suggestedBy: 'bob', templateId: 'pub', creatorId: 'alice', status: 'pending',
    title: 'Idea', description: 'Why', changes: '', ...extra,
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

  it('bounds suggestion sizes', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    await assertFails(setDoc(doc(bob, 'templates/pub/suggestions/s4'), suggestion({ title: 'x'.repeat(101) })))
    await assertFails(setDoc(doc(bob, 'templates/pub/suggestions/s5'), suggestion({ description: 'x'.repeat(1001) })))
    await assertFails(setDoc(doc(bob, 'templates/pub/suggestions/s6'), suggestion({ changes: 'x'.repeat(2001) })))
    await assertFails(setDoc(doc(bob, 'templates/pub/suggestions/s7'), suggestion({ title: 5 })))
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

// Every query and write in lib/backend/firebase/data.ts and auth.ts, in the same shape,
// must be allowed for the signed-in owner. If one of these fails the app breaks in
// production with "Missing or insufficient permissions".
describe('client queries used by lib/backend/firebase', () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'users/alice'), baseUser('alice'))
      await setDoc(doc(db, 'users/bob'), baseUser('bob'))
      await setDoc(doc(db, 'templates/pub'), baseTemplate('alice', { isPublished: true, name: 'Pub', version: 1, createdAt: 2 }))
      await setDoc(doc(db, 'templates/draft'), baseTemplate('alice', { name: 'Draft', createdAt: 1 }))
      await setDoc(doc(db, 'userProjects/bp'), { userId: 'bob', templateId: 'pub', title: 'b' })
      await setDoc(doc(db, 'templates/pub/suggestions/s1'), {
        suggestedBy: 'bob', templateId: 'pub', creatorId: 'alice', status: 'pending', title: 't', description: 'd', changes: '',
        patch: { name: 'Better' }, createdAt: 1,
      })
    })
  })

  it('auth: createUserProfile, login touch, updateUserProfile, getUserProfile', async () => {
    const carol = env.authenticatedContext('carol').firestore()
    await assertSucceeds(setDoc(doc(carol, 'users/carol'), {
      uid: 'carol', email: 'c@example.com', displayName: 'C', photoURL: '', accountType: 'free', tier: 'standard',
      createdAt: 1, updatedAt: 1, totalEarnings: 0, onboardingCompleted: false,
    }))
    await assertSucceeds(setDoc(doc(carol, 'users/carol'), { updatedAt: 2 }, { merge: true }))
    await assertSucceeds(updateDoc(doc(carol, 'users/carol'), { bio: 'b', premiumInterest: true, onboardingCompleted: true, updatedAt: 3 }))
    await assertSucceeds(getDoc(doc(carol, 'users/carol')))
  })

  it('templates: library, mine, get, create, update, publish, unpublish, delete', async () => {
    const alice = env.authenticatedContext('alice').firestore()
    const bob = env.authenticatedContext('bob').firestore()
    await assertSucceeds(getDocs(query(collection(bob, 'templates'), where('isPublished', '==', true), orderBy('usageCount', 'desc'), limit(100))))
    await assertSucceeds(getDocs(query(collection(alice, 'templates'), where('creatorId', '==', 'alice'))))
    // asking for someone else's templates would include drafts, so it is denied
    await assertFails(getDocs(query(collection(bob, 'templates'), where('creatorId', '==', 'alice'))))
    await assertSucceeds(getDoc(doc(bob, 'templates/pub')))
    await assertSucceeds(setDoc(doc(alice, 'templates/new'), baseTemplate('alice', { name: 'New', creatorName: 'Alice', createdAt: 3, updatedAt: 3, version: 1 })))
    await assertSucceeds(updateDoc(doc(alice, 'templates/new'), { tags: ['a'], updatedAt: 4 }))
    await assertSucceeds(updateDoc(doc(alice, 'templates/new'), { isPublished: true, revenuePercentage: 30, updatedAt: 5 }))
    await assertSucceeds(updateDoc(doc(alice, 'templates/new'), { isPublished: false, updatedAt: 6 }))
    await assertSucceeds(deleteDoc(doc(alice, 'templates/new')))
  })

  it('projects: create (with first-use log), list, get, update, delete; duplicate does not count again', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    // createUserProject: check for an existing log, then one batch
    const existing = await assertSucceeds(getDoc(doc(bob, 'templates/pub/usage/bob')))
    if (existing.exists()) throw new Error('unexpected log')
    const batch = writeBatch(bob)
    batch.set(doc(bob, 'userProjects/np'), { userId: 'bob', templateId: 'pub', templateSource: 'user', title: 'n', chapters: [], createdAt: 1, updatedAt: 1 })
    batch.set(doc(bob, 'templates/pub/usage/bob'), { templateId: 'pub', userId: 'bob', creatorId: 'alice', projectId: 'np', ebookTitle: 'n', usedAt: 1 })
    batch.update(doc(bob, 'templates/pub'), { usageCount: increment(1) })
    await assertSucceeds(batch.commit())
    // second project (e.g. Duplicate on the dashboard): log exists, project only
    const again = await assertSucceeds(getDoc(doc(bob, 'templates/pub/usage/bob')))
    if (!again.exists()) throw new Error('log should exist')
    await assertSucceeds(setDoc(doc(bob, 'userProjects/copy'), { userId: 'bob', templateId: 'pub', templateSource: 'user', title: 'n (copy)', chapters: [], createdAt: 2, updatedAt: 2 }))
    await assertSucceeds(getDocs(query(collection(bob, 'userProjects'), where('userId', '==', 'bob'))))
    await assertSucceeds(getDoc(doc(bob, 'userProjects/np')))
    await assertSucceeds(updateDoc(doc(bob, 'userProjects/np'), { title: 'renamed', updatedAt: 3 }))
    await assertSucceeds(deleteDoc(doc(bob, 'userProjects/copy')))
    // the creator can read usage of their templates (collection group)
    const alice = env.authenticatedContext('alice').firestore()
    await assertSucceeds(getDocs(query(collectionGroup(alice, 'usage'), where('creatorId', '==', 'alice'))))
  })

  it('drafts: save (merge with server timestamp), get, clear', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    await assertSucceeds(setDoc(doc(bob, 'userDrafts/bob'), { ebook: { title: 'd', chapters: [] }, userId: 'bob', updatedAt: serverTimestamp() }, { merge: true }))
    await assertSucceeds(getDoc(doc(bob, 'userDrafts/bob')))
    await assertSucceeds(deleteDoc(doc(bob, 'userDrafts/bob')))
    await assertFails(getDoc(doc(env.authenticatedContext('alice').firestore(), 'userDrafts/bob')))
  })

  it('suggestions: create, mine, creator inbox, pending counts, resolve with patch, withdraw', async () => {
    const bob = env.authenticatedContext('bob').firestore()
    const alice = env.authenticatedContext('alice').firestore()
    await assertSucceeds(setDoc(doc(bob, 'templates/pub/suggestions/s2'), {
      templateId: 'pub', suggestedBy: 'bob', suggestedByName: 'Bob', creatorId: 'alice', title: 't', description: 'd', changes: '',
      status: 'pending', createdAt: 2,
    }))
    await assertSucceeds(getDocs(query(collection(bob, 'templates', 'pub', 'suggestions'), where('suggestedBy', '==', 'bob'))))
    await assertSucceeds(getDocs(query(collection(alice, 'templates', 'pub', 'suggestions'), where('creatorId', '==', 'alice'))))
    await assertSucceeds(getDocs(query(collectionGroup(alice, 'suggestions'), where('creatorId', '==', 'alice'))))
    const batch = writeBatch(alice)
    batch.update(doc(alice, 'templates/pub'), { name: 'Better', version: 2, updatedAt: 9 })
    batch.update(doc(alice, 'templates/pub/suggestions/s1'), { status: 'approved', resolvedAt: 9 })
    await assertSucceeds(batch.commit())
    await assertSucceeds(deleteDoc(doc(bob, 'templates/pub/suggestions/s2')))
  })
})
