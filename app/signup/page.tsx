'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { signUp, signInWithGoogle, getAuthErrorMessage, getUserProfile, supportsGoogleSignIn } from '@/lib/auth'
import { resolveRedirect, redirectQuery } from '@/lib/redirect'
import { Button } from '@/components/ui/button'
import { getBackend } from '@/lib/backend/provider'
import FirebaseConfigNotice from '@/components/firebase-config-notice'
import AuthShell from '@/components/app/auth-shell'
import Notice from '@/components/app/notice'
import { Loader2 } from 'lucide-react'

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
    <AuthShell title="Create your account" description="Free to start. Your first book can be ready today.">
      <FirebaseConfigNotice />
      {error && (
        <Notice tone="error" role="alert" className="mb-4">
          {error}
        </Notice>
      )}

      {showGoogle && (
        <>
          <Button onClick={handleGoogleSignUp} disabled={isLoading} variant="outline" size="lg" className="w-full">
            {googleLoading && <Loader2 aria-hidden="true" className="animate-spin" />}
            Continue with Google
          </Button>
          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or sign up with email</span>
            <div className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      <form onSubmit={handleSignUp} noValidate className="space-y-5">
          <div>
            <label htmlFor="signup-1" className="field-label">Full Name</label>
            <input id="signup-1" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required autoComplete="name" className="field-control" placeholder="John Doe" />
          </div>
          <div>
            <label htmlFor="signup-2" className="field-label">Email</label>
            <input id="signup-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" className="field-control" placeholder="you@example.com" />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="signup-3" className="field-label">Password</label>
            <input id="signup-3" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" className="field-control" placeholder="Min. 6 characters" minLength={6} />
          </div>
          <div>
            <label htmlFor="signup-4" className="field-label">Confirm Password</label>
            <input id="signup-4" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password" className="field-control" placeholder="Re-enter your password" />
          </div>
          </div>
          <Button type="submit" disabled={isLoading} size="lg" className="w-full">
            {loading ? (
              <>
                <Loader2 aria-hidden="true" className="animate-spin" /> Creating account...
              </>
            ) : (
              'Create Account'
            )}
          </Button>
        </form>

      <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">
        By creating an account, you agree to our Terms of Service and Privacy Policy.
      </p>
      <p className="mt-6 border-t border-border pt-6 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href="/login" className="link-primary inline-flex min-h-11 items-center sm:min-h-0">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}
