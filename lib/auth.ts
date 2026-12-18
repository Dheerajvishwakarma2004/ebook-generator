// Facade with the original export names. Dispatches to the active backend
// (see lib/backend/provider.ts).
import type { EditableUserFields, User } from './types'
import type { AuthUser, BackendId } from './backend/types'
import { firebaseAuthBackend } from './backend/firebase/auth'
import { customAuthBackend } from './backend/custom/auth'
import { getAuthBackend } from './backend'

export { getAuthErrorMessage } from './backend/errors'
export type { AuthUser } from './backend/types'

export const signUp = (email: string, password: string, displayName: string) =>
  getAuthBackend().signUp(email, password, displayName)
export const signIn = (email: string, password: string) => getAuthBackend().signIn(email, password)
export const signInWithGoogle = () => getAuthBackend().signInWithGoogle()
export const resetPassword = (email: string) => getAuthBackend().resetPassword(email)
export const logOut = () => getAuthBackend().logOut()
export const getUserProfile = (uid: string): Promise<User | null> => getAuthBackend().getUserProfile(uid)
export const updateUserProfile = (uid: string, updates: Partial<EditableUserFields>) =>
  getAuthBackend().updateUserProfile(uid, updates)
export const subscribeToAuthState = (callback: (user: AuthUser | null) => void) =>
  getAuthBackend().subscribeToAuthState(callback)
/** True when the active backend (or the given one) offers Google sign-in. */
export const supportsGoogleSignIn = (backend?: BackendId) =>
  backend ? (backend === 'custom' ? customAuthBackend : firebaseAuthBackend).supportsGoogleSignIn : getAuthBackend().supportsGoogleSignIn
/** True when the active backend (or the given one) can complete a password reset. */
export const supportsPasswordReset = (backend?: BackendId) =>
  backend ? (backend === 'custom' ? customAuthBackend : firebaseAuthBackend).supportsPasswordReset : getAuthBackend().supportsPasswordReset
