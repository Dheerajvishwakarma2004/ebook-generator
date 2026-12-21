'use client'

import React, { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { signIn, signInWithGoogle, resetPassword, getAuthErrorMessage, getUserProfile, supportsGoogleSignIn, supportsPasswordReset } from '@/lib/auth'
import { resolveRedirect, redirectQuery } from '@/lib/redirect'
import { Button } from '@/components/ui/button'
import { getBackend } from '@/lib/backend/provider'
import FirebaseConfigNotice from '@/components/firebase-config-notice'
import AuthShell from '@/components/app/auth-shell'
import Notice from '@/components/app/notice'
import { Loader2 } from 'lucide-react'

export default function LoginPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  // Same-origin paths only (open-redirect safe); keeps the legacy ?template= param
  const target = resolveRedirect(searchParams)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [showReset, setShowReset] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [resetLoading, setResetLoading] = useState(false)

  // Users who have not finished onboarding (e.g. first Google sign-in) go there first
  const goAfterAuth = async (uid: string) => {
    const profile = await getUserProfile(uid)
    if (profile && profile.onboardingCompleted === false) {
      router.push(`/onboarding${redirectQuery(target)}`)
    } else {
      router.push(target)
    }
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (!email.trim()) return setError('Please enter your email.')
    if (!email.includes('@')) return setError('Please enter a valid email address.')
    if (!password) return setError('Please enter your password.')
    setLoading(true)

    try {
      const user = await signIn(email, password)
      await goAfterAuth(user.uid)
    } catch (err) {
      setError(getAuthErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setError('')
    setSuccess('')
    setGoogleLoading(true)

    try {
      const user = await signInWithGoogle()
      await goAfterAuth(user.uid)
    } catch (err) {
      setError(getAuthErrorMessage(err))
    } finally {
      setGoogleLoading(false)
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setResetLoading(true)

    try {
      await resetPassword(resetEmail)
      setSuccess('Password reset email sent. Check your inbox.')
      setShowReset(false)
      setResetEmail('')
    } catch (err) {
      setError(getAuthErrorMessage(err))
    } finally {
      setResetLoading(false)
    }
  }

  const isLoading = loading || googleLoading
  const backend = getBackend()
  const showGoogle = supportsGoogleSignIn(backend)
  const canReset = supportsPasswordReset(backend)

  return (
    <AuthShell title="Welcome back" description="Sign in to keep writing.">
      <FirebaseConfigNotice />
      <div className="space-y-4">
        {error && (
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        )}
        {success && (
          <Notice tone="success" role="status">
            {success}
          </Notice>
        )}
      </div>

      {showGoogle && (
        <>
          <Button onClick={handleGoogleSignIn} disabled={isLoading} variant="outline" size="lg" className="mt-4 w-full">
            {googleLoading ? <Loader2 aria-hidden="true" className="animate-spin" /> : <GoogleIcon />}
            Continue with Google
          </Button>
          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or sign in with email</span>
            <div className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      {showReset && canReset ? (
        <form onSubmit={handleResetPassword} className="mt-4 space-y-5">
          <p className="text-sm text-muted-foreground">Enter your email and we will send you a link to reset your password.</p>
          <div>
            <label htmlFor="login-1" className="field-label">Email</label>
            <input id="login-1" type="email" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} required className="field-control" placeholder="you@example.com" />
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setShowReset(false)} className="flex-1">Cancel</Button>
            <Button type="submit" disabled={resetLoading} className="flex-1">{resetLoading ? 'Sending...' : 'Send Reset Link'}</Button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSignIn} noValidate className="mt-4 space-y-5">
          <div>
            <label htmlFor="login-2" className="field-label">Email</label>
            <input id="login-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" className="field-control" placeholder="you@example.com" />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="login-password" className="field-label">Password</label>
              {canReset && (
                <button
                  type="button"
                  onClick={() => {
                    setShowReset(true)
                    setResetEmail(email)
                  }}
                  className="link-primary mb-1.5 inline-flex min-h-11 items-center text-sm sm:min-h-0"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <input id="login-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" className="field-control" placeholder="Enter your password" />
            {!canReset && <p className="field-hint">Password reset is not available on this backend</p>}
          </div>
          <Button type="submit" disabled={isLoading} size="lg" className="w-full">
            {loading ? (
              <>
                <Loader2 aria-hidden="true" className="animate-spin" /> Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </Button>
        </form>
      )}

      <p className="mt-8 border-t border-border pt-6 text-center text-sm text-muted-foreground">
        {"Don't have an account? "}
        <Link href={`/signup${redirectQuery(target)}`} className="link-primary inline-flex min-h-11 items-center sm:min-h-0">
          Create one
        </Link>
      </p>
    </AuthShell>
  )
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  )
}
