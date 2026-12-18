'use client'

import React from "react"

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { subscribeToAuthState, getUserProfile } from '@/lib/auth'
import type { AuthUser } from '@/lib/backend/types'
import { useBackend } from '@/lib/backend/provider'
import type { User } from '@/lib/types'

interface AuthContextType {
  user: AuthUser | null
  userProfile: User | null
  loading: boolean
  isAuthenticated: boolean
  refreshProfile: () => Promise<User | null>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [userProfile, setUserProfile] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  // Re-subscribe when the active backend changes at runtime
  const [backend] = useBackend()

  // Re-read the profile (e.g. after onboarding or when sign-up created it after the auth event)
  const refreshProfile = useCallback(async () => {
    if (!user) return null
    const profile = await getUserProfile(user.uid)
    setUserProfile(profile)
    return profile
  }, [user])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while the new backend reports its session
    setLoading(true)
    let cancelled = false
    const unsubscribe = subscribeToAuthState(async (authUser) => {
      if (cancelled) return
      setUser(authUser)
      if (authUser) {
        try {
          const profile = await getUserProfile(authUser.uid)
          if (!cancelled) setUserProfile(profile)
        } catch {
          // Rules not deployed yet -- auth still works
          console.warn('Profile fetch failed. For Firebase, deploy firestore.rules.')
          if (!cancelled) setUserProfile(null)
        }
      } else {
        setUserProfile(null)
      }
      if (!cancelled) setLoading(false)
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [backend])

  const value: AuthContextType = {
    user,
    userProfile,
    loading,
    isAuthenticated: !!user,
    refreshProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
