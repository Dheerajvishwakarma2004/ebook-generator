'use client'

import type { EditableUserFields, User } from '@/lib/types'
import type { AuthBackend, AuthUser } from '../types'
import { api, BackendHttpError } from './http'

type Listener = (user: AuthUser | null) => void
const listeners = new Set<Listener>()

function publish(user: AuthUser | null) {
  listeners.forEach((l) => l(user))
}

// Errors carry a Firebase-style `code` so getAuthErrorMessage shows the same text
function asAuthError(error: unknown): never {
  if (error instanceof BackendHttpError) {
    throw Object.assign(new Error(error.message), { code: error.code })
  }
  throw error
}

async function refresh(): Promise<AuthUser | null> {
  try {
    const { user } = await api<{ user: AuthUser | null }>('GET', 'auth/me')
    publish(user)
    return user
  } catch {
    publish(null)
    return null
  }
}

export const customAuthBackend: AuthBackend = {
  id: 'custom',
  supportsGoogleSignIn: false,
  supportsPasswordReset: false,

  async signUp(email, password, displayName) {
    try {
      const { user } = await api<{ user: AuthUser }>('POST', 'auth/signup', { email, password, displayName })
      publish(user)
      return user
    } catch (error) {
      return asAuthError(error)
    }
  },

  async signIn(email, password) {
    try {
      const { user } = await api<{ user: AuthUser }>('POST', 'auth/login', { email, password })
      publish(user)
      return user
    } catch (error) {
      return asAuthError(error)
    }
  },

  async signInWithGoogle() {
    throw Object.assign(new Error('Google sign-in is not available with this backend.'), {
      code: 'auth/operation-not-allowed',
    })
  },

  async resetPassword(email) {
    try {
      await api('POST', 'auth/password-reset-request', { email })
    } catch (error) {
      asAuthError(error)
    }
  },

  async logOut() {
    try {
      await api('POST', 'auth/logout', {})
    } finally {
      publish(null)
    }
  },

  async getUserProfile(uid): Promise<User | null> {
    try {
      return await api<User>('GET', `users/${encodeURIComponent(uid)}`)
    } catch (error) {
      if (error instanceof BackendHttpError && (error.status === 404 || error.status === 401)) return null
      console.warn('Could not fetch user profile:', error)
      return null
    }
  },

  async updateUserProfile(uid, updates: Partial<EditableUserFields>) {
    await api('PATCH', `users/${encodeURIComponent(uid)}`, updates)
  },

  subscribeToAuthState(callback) {
    listeners.add(callback)
    // refresh() publishes the server's answer to every listener, including this one
    void refresh()
    return () => {
      listeners.delete(callback)
    }
  },
}
