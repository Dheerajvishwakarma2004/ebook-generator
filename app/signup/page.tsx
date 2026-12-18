'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { signUp, signInWithGoogle, getAuthErrorMessage, getUserProfile, supportsGoogleSignIn } from '@/lib/auth'
import { resolveRedirect, redirectQuery } from '@/lib/redirect'
import { Button } from '@/components/ui/button'
import { getBackend } from '@/lib/backend/provider'
import FirebaseConfigNotice from '@/components/firebase-config-notice'

export default function SignUpPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  // Read at click time (avoids needing a Suspense boundary for useSearchParams)
  const onboardingUrl = () =>
    `/onboarding${redirectQuery(resolveRedirect(new URLSearchParams(window.location.search)))}`

  const validate = (): string | null => {
    if (!displayName.trim()) return 'Please enter your name.'
    if (displayName.trim().length < 2) return 'Name must be at least 2 characters.'
    if (!email.trim()) return 'Please enter your email.'
    if (!email.includes('@')) return 'Please enter a valid email address.'
    if (password.length < 6) return 'Password must be at least 6 characters.'
    if (password !== confirmPassword) return 'Passwords do not match.'
    return null
  }

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }

    setLoading(true)

    try {
      await signUp(email, password, displayName.trim())
      router.push(onboardingUrl())
    } catch (err) {
      setError(getAuthErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignUp = async () => {
    setError('')
    setGoogleLoading(true)

    try {
      const user = await signInWithGoogle()
      // Google "sign up" may be an existing account: only new profiles need onboarding
      const profile = await getUserProfile(user.uid)
      if (profile && profile.onboardingCompleted !== false) {
        router.push(resolveRedirect(new URLSearchParams(window.location.search)))
      } else {
        router.push(onboardingUrl())
      }
    } catch (err) {
      setError(getAuthErrorMessage(err))
    } finally {
      setGoogleLoading(false)
    }
  }

  const isLoading = loading || googleLoading
  const backend = getBackend()
  const showGoogle = supportsGoogleSignIn(backend)

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-md">
        {/* Back to home */}
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to templates
        </Link>

        <div className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent">
              <svg className="h-6 w-6 text-accent-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-foreground">Create your account</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Start creating beautiful ebooks in seconds
            </p>
          </div>

          <FirebaseConfigNotice />
          {/* Error */}
          {error && (
            <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <svg className="mt-0.5 h-4 w-4 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
              {error}
            </div>
          )}

          {showGoogle && (
            <>
          {/* Google Sign-Up */}
          <Button
            onClick={handleGoogleSignUp}
            disabled={isLoading}
            variant="outline"
            className="w-full rounded-lg py-2.5 text-sm font-medium transition-all disabled:opacity-50 bg-transparent"
          >
            {googleLoading ? (
              <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-muted-foreground border-t-foreground" />
            ) : (
              <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
              </svg>
            )}
            Continue with Google
          </Button>

          {/* Divider */}
          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or sign up with email</span>
            <div className="h-px flex-1 bg-border" />
          </div>
            </>
          )}

          <form onSubmit={handleSignUp} noValidate className="space-y-4">
            <div>
              <label htmlFor="signup-1" className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Full Name
              </label>
              <input
                id="signup-1"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                autoComplete="name"
                className="mt-2 w-full rounded-lg border border-border bg-background px-4 py-2.5 text-sm text-foreground placeholder-muted-foreground transition-all focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none"
                placeholder="John Doe"
              />
            </div>

            <div>
              <label htmlFor="signup-2" className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Email
              </label>
              <input
                id="signup-2"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="mt-2 w-full rounded-lg border border-border bg-background px-4 py-2.5 text-sm text-foreground placeholder-muted-foreground transition-all focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="signup-3" className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Password
              </label>
              <input
                id="signup-3"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="new-password"
                minLength={6}
                className="mt-2 w-full rounded-lg border border-border bg-background px-4 py-2.5 text-sm text-foreground placeholder-muted-foreground transition-all focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none"
                placeholder="Min. 6 characters"
              />
            </div>

            <div>
              <label htmlFor="signup-4" className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Confirm Password
              </label>
              <input
                id="signup-4"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
                className="mt-2 w-full rounded-lg border border-border bg-background px-4 py-2.5 text-sm text-foreground placeholder-muted-foreground transition-all focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none"
                placeholder="Re-enter your password"
              />
            </div>

            <Button
              type="submit"
              disabled={isLoading}
              className="mt-2 w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground transition-all hover:bg-accent/90 disabled:opacity-50"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-accent-foreground/40 border-t-accent-foreground" />
                  Creating account...
                </div>
              ) : (
                'Create Account'
              )}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link href="/login" className="font-semibold text-accent hover:text-accent/80">
              Sign in
            </Link>
          </p>

          <p className="mt-4 text-center text-[11px] leading-relaxed text-muted-foreground/70">
            By creating an account, you agree to our Terms of Service and Privacy Policy.
          </p>
        </div>
      </div>
    </div>
  )
}
