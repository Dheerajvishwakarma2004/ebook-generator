'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import { updateUserProfile } from '@/lib/auth'
import { resolveRedirect } from '@/lib/redirect'
import { BookOpenText, Check, FileUp, LayoutTemplate, PenLine, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import AppHeader from '@/components/app/app-header'
import Notice from '@/components/app/notice'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

const STEPS = ['Welcome', 'Your focus', 'Profile'] as const

function Shell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader variant="minimal" />
      <main id="main" className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <ol aria-label="Onboarding progress" className="mb-8 grid grid-cols-3 gap-2">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === step ? 'step' : undefined} className="space-y-2">
              <span className={cn('block h-1.5 rounded-full', i <= step ? 'bg-primary' : 'bg-border')} />
              <span className={cn('block text-xs font-medium', i === step ? 'text-foreground' : 'text-muted-foreground')}>
                <span className="sr-only">Step {i + 1} of 3: </span>
                {label}
              </span>
            </li>
          ))}
        </ol>
        <div className="surface-card p-6 sm:p-10">{children}</div>
      </main>
    </div>
  )
}

function Choice({
  selected,
  onSelect,
  title,
  badge,
  children,
}: {
  selected: boolean
  onSelect: () => void
  title: string
  badge?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-4 rounded-lg border-2 p-5 text-left transition-colors',
        selected ? 'border-primary bg-primary-soft/60' : 'border-border bg-card hover:border-foreground/25'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
          selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input'
        )}
      >
        {selected && <Check className="h-3 w-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold text-foreground">{title}</span>
          {badge}
        </span>
        <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{children}</span>
      </span>
    </button>
  )
}

const ListItem = ({ children, testId }: { children: React.ReactNode; testId?: string }) => (
  <li className="flex items-start gap-2" data-testid={testId}>
    <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success" />
    <span>{children}</span>
  </li>
)


type OnboardingStep = 'guide' | 'role-select' | 'profile'

export default function OnboardingPage() {
  const router = useRouter()
  const { user, userProfile, loading: authLoading, refreshProfile } = useAuth()
  const [step, setStep] = useState<OnboardingStep>('guide')
  const [bio, setBio] = useState('')
  const [userRole, setUserRole] = useState<'creator' | 'regular'>('regular')
  const [accountType, setAccountType] = useState<'free' | 'premium'>('free')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Unauthenticated users go to sign-up; completed users skip onboarding.
  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/signup')
      return
    }
    if (userProfile?.onboardingCompleted) {
      router.replace(resolveRedirect(new URLSearchParams(window.location.search)))
    }
  }, [authLoading, user, userProfile, router])

  if (authLoading) {
    return (
      <Shell step={0}>
        <div role="status" aria-label="Loading" className="space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Shell>
    )
  }

  if (!user) {
    return null // redirecting in effect
  }

  const handleSkipGuide = () => {
    setStep('role-select')
  }

  const handleRoleSelect = () => {
    setStep('profile')
  }

  const handleBackToRole = () => {
    setStep('role-select')
  }

  const handleComplete = async () => {
    setError('')
    setLoading(true)

    try {
      // Premium cannot be self-assigned (rules forbid client writes to accountType).
      // The choice is stored as interest only; real upgrades need a server-side flow.
      await updateUserProfile(user.uid, {
        bio: bio.trim(),
        premiumInterest: accountType === 'premium',
        onboardingCompleted: true,
      })
      await refreshProfile().catch(() => null)
      router.push(resolveRedirect(new URLSearchParams(window.location.search)))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update profile'
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  if (step === 'guide') {
    const features = [
      { icon: LayoutTemplate, title: 'Start from a template', body: 'Pick a design, then write your chapters and download your book as EPUB, HTML or PDF.' },
      { icon: PenLine, title: 'Make it yours', body: 'Edit every word and move the cover text and chapter headings in your own copy.' },
      { icon: Share2, title: 'Share templates', body: 'Publish your own designs for others. Creators get a fixed 30% revenue share perk.', note: 'Payouts: available in a future release' },
      { icon: FileUp, title: 'Premium import (optional)', body: 'Create templates from a .txt or .md document with rule-based detection. Premium is granted by the site team.' },
    ]
    return (
      <Shell step={0}>
        <div aria-hidden="true" className="mb-5 flex h-12 w-12 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <BookOpenText className="h-6 w-6" />
        </div>
        <h1 className="type-h1">Welcome to eBook Generator</h1>
        <p className="mt-2 text-base text-muted-foreground">Here is what you can do. It takes a minute to set up.</p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {features.map((f) => (
            <li key={f.title} className="rounded-lg border border-border bg-background p-4">
              <f.icon aria-hidden="true" className="h-5 w-5 text-primary" />
              <h2 className="mt-3 text-sm font-semibold text-foreground">{f.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
              {f.note && (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="soon">Coming soon</Badge> {f.note}
                </p>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button onClick={handleSkipGuide} variant="ghost">Skip for now</Button>
          <Button onClick={handleSkipGuide}>Continue</Button>
        </div>
      </Shell>
    )
  }

  if (step === 'role-select') {
    return (
      <Shell step={1}>
        <h1 className="type-h1">How will you use eBook Generator?</h1>
        <p className="mt-2 text-base text-muted-foreground">This only changes what we show first. You can do both.</p>
        <div role="group" aria-label="Role" className="mt-8 space-y-3">
          <Choice selected={userRole === 'regular'} onSelect={() => setUserRole('regular')} title="Author">
            Write books with templates from the library.
            <ul className="mt-3 space-y-1.5">
              <ListItem>Browse and use templates</ListItem>
              <ListItem>Create and edit ebooks</ListItem>
              <ListItem>Suggest improvements to templates</ListItem>
            </ul>
          </Choice>
          <Choice selected={userRole === 'creator'} onSelect={() => setUserRole('creator')} title="Creator">
            Design and publish templates that other writers can use.
            <ul className="mt-3 space-y-1.5">
              <ListItem>Create custom templates</ListItem>
              <ListItem>Publish templates to the library</ListItem>
              <ListItem>See how often your templates are used</ListItem>
              <ListItem>Fixed 30% revenue share perk</ListItem>
            </ul>
            <span className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="soon">Coming soon</Badge>
              <span data-testid="payouts-future">Payouts: available in a future release</span>
            </span>
          </Choice>
        </div>
        <div className="mt-8 flex justify-end">
          <Button onClick={handleRoleSelect} className="w-full sm:w-auto">Continue</Button>
        </div>
      </Shell>
    )
  }

  return (
    <Shell step={2}>
      <h1 className="type-h1">Complete your profile</h1>
      <p className="mt-2 text-base text-muted-foreground">A short bio appears with templates you publish.</p>
      <div className="mt-8 space-y-6">
        {error && <Notice tone="error" role="alert">{error}</Notice>}

        {userRole === 'creator' && (
          <div role="group" aria-labelledby="onb-account-type">
            <p id="onb-account-type" className="field-label">Account type</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Choice selected={accountType === 'free'} onSelect={() => setAccountType('free')} title="Free Creator">
                Create and use templates, and publish your own to the library.
              </Choice>
              <Choice
                selected={accountType === 'premium'}
                onSelect={() => setAccountType('premium')}
                title="Premium Creator"
                badge={<Badge variant="soon">Coming soon</Badge>}
              >
                Template import from .txt or .md documents. Registers your interest; premium is not active yet.
              </Choice>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="onb-1" className="field-label">
            Bio <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <textarea
            id="onb-1"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={160}
            rows={3}
            aria-describedby="onb-1-count"
            className="field-control resize-none"
            placeholder={userRole === 'creator' ? 'Tell us about yourself and your template creations...' : 'Tell us about yourself...'}
          />
          <p id="onb-1-count" className="field-hint">{bio.length}/160 characters</p>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:justify-between">
          <Button onClick={handleBackToRole} variant="ghost">Back</Button>
          <Button onClick={handleComplete} disabled={loading}>
            {loading ? 'Setting up...' : 'Complete Setup'}
          </Button>
        </div>
      </div>
    </Shell>
  )
}
