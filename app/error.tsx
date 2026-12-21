'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import Logo from '@/components/app/logo'
import { Button } from '@/components/ui/button'

/** Route error boundary: shown when a page throws while rendering. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-content items-center px-4 sm:px-6 lg:px-8">
          <Logo />
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-content flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive-soft text-destructive">
          <AlertTriangle className="h-6 w-6" />
        </span>
        <h1 className="type-h1 mt-5">Something went wrong</h1>
        <p className="mt-3 max-w-md text-base leading-relaxed text-muted-foreground">
          The page hit an unexpected error. Your saved work is safe. Try again, or go back to your dashboard.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button size="lg" onClick={reset}>Try again</Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
        </div>
      </main>
    </div>
  )
}
