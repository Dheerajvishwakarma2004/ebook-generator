import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth'
import { doc, setDoc, getDoc } from 'firebase/firestore'
import { auth, db, isFirebaseConfigured } from '@/lib/firebase'
import type { User, EditableUserFields } from '@/lib/types'
import type { AuthBackend, AuthUser } from '../types'

function toAuthUser(u: FirebaseUser): AuthUser {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoURL: u.photoURL,
    emailVerified: u.emailVerified,
  }
}

function assertConfigured() {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured. Copy .env.local.example to .env.local and fill in your project values.')
  }
}

// ===== Create or update user profile in Firestore =====
async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string,
  photoURL?: string
): Promise<User | null> {
  try {
    const userRef = doc(db, 'users', uid)
    const existing = await getDoc(userRef)

    if (existing.exists()) {
      // Update last login
      await setDoc(userRef, { updatedAt: Date.now() }, { merge: true })
      return existing.data() as User
    }

    const userProfile: User = {
      uid,
      email,
      displayName,
      photoURL: photoURL || '',
      accountType: 'free',
      tier: 'standard',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      totalEarnings: 0,
      onboardingCompleted: false,
    }

    await setDoc(userRef, userProfile)
    return userProfile
  } catch (error) {
    console.error('Firestore profile sync failed (check Firestore rules):', error)
    // Return a local-only profile so auth still works
    return {
      uid,
      email,
      displayName,
      photoURL: photoURL || '',
      accountType: 'free',
      tier: 'standard',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      totalEarnings: 0,
      // Unknown (profile could not be read or written): do not trap the user in onboarding
      onboardingCompleted: true,
    }
  }
}

// ===== Sign up with email and password =====
async function signUp(email: string, password: string, displayName: string) {
  assertConfigured()
  const userCred = await createUserWithEmailAndPassword(auth, email, password)
  const user = userCred.user

  // Set display name on Firebase Auth profile
  await updateProfile(user, { displayName })

  // Create Firestore profile
  await ensureUserProfile(user.uid, user.email ?? email, displayName)

  // Send verification email (non-blocking)
  sendEmailVerification(user).catch(() => {})

  return toAuthUser(user)
}

// ===== Sign in with email and password =====
async function signIn(email: string, password: string) {
  assertConfigured()
  const userCred = await signInWithEmailAndPassword(auth, email, password)
  // Update last login timestamp
  await ensureUserProfile(
    userCred.user.uid,
    userCred.user.email ?? email,
    userCred.user.displayName || 'User'
  )
  return toAuthUser(userCred.user)
}

// ===== Sign in with Google =====
const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })

async function signInWithGoogle() {
  assertConfigured()
  const result = await signInWithPopup(auth, googleProvider)
  const user = result.user

  // Create or update Firestore profile
  await ensureUserProfile(
    user.uid,
    user.email ?? '',
    user.displayName || 'User',
    user.photoURL || undefined
  )

  return toAuthUser(user)
}

// ===== Password reset =====
async function resetPassword(email: string) {
  assertConfigured()
  await sendPasswordResetEmail(auth, email)
}

// ===== Sign out =====
async function logOut() {
  await signOut(auth)
}

// ===== Get current user profile from Firestore =====
async function getUserProfile(uid: string): Promise<User | null> {
  try {
    const userDoc = await getDoc(doc(db, 'users', uid))
    return userDoc.exists() ? (userDoc.data() as User) : null
  } catch (error) {
    // Firestore rules not deployed yet or permissions issue
    console.warn('Could not fetch user profile from Firestore:', error)
    return null
  }
}

// ===== Update user profile =====
// Only client-editable fields are accepted; accountType, tier and totalEarnings are
// server-controlled and rejected by firestore.rules.
async function updateUserProfile(uid: string, updates: Partial<EditableUserFields>) {
  const userRef = doc(db, 'users', uid)
  await setDoc(userRef, { ...updates, updatedAt: Date.now() }, { merge: true })
}

// ===== Subscribe to auth state changes =====
function subscribeToAuthState(callback: (user: AuthUser | null) => void) {
  return onAuthStateChanged(auth, (u) => callback(u ? toAuthUser(u) : null))
}

export const firebaseAuthBackend: AuthBackend = {
  id: 'firebase',
  supportsGoogleSignIn: true,
  supportsPasswordReset: true,
  signUp,
  signIn,
  signInWithGoogle,
  resetPassword,
  logOut,
  getUserProfile,
  updateUserProfile,
  subscribeToAuthState,
}
