import Link from 'next/link'
import AppHeader from '@/components/app/app-header'
import AppFooter from '@/components/app/app-footer'
import { Button } from '@/components/ui/button'

export const metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      <main id="main" className="mx-auto flex w-full max-w-content flex-1 flex-col items-center justify-center px-4 py-20 text-center sm:px-6">
        <p className="font-serif text-7xl font-semibold text-primary/20 sm:text-8xl" aria-hidden="true">404</p>
        <h1 className="type-h1 mt-2">This page is not in the book</h1>
        <p className="mt-3 max-w-md text-base leading-relaxed text-muted-foreground">
          The link may be old or mistyped. Head back to the start, or find a template in the library.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/">Go to the home page</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/library">Browse templates</Link>
          </Button>
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
