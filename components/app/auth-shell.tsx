import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { templates } from '@/lib/templates'
import BookCover from '@/components/book-cover'
import AppHeader from './app-header'

const covers = ['classic-novel', 'cookbook', 'poetry-collection'].map((id) => templates.find((t) => t.id === id)!)

interface AuthShellProps {
  title: string
  description: string
  children: ReactNode
}

/** Sign-in and sign-up layout: the form on the left, a quiet brand panel on wide screens. */
export default function AuthShell({ title, description, children }: AuthShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader variant="minimal" />
      <main id="main" className="mx-auto grid w-full max-w-content flex-1 items-start gap-12 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-2 lg:items-center lg:px-8">
        <div className="mx-auto w-full max-w-md">
          <h1 className="type-h1">{title}</h1>
          <p className="mt-2 text-base text-muted-foreground">{description}</p>
          <div className="mt-8">{children}</div>
        </div>

        <div aria-hidden="true" className="relative hidden h-full min-h-[520px] overflow-hidden rounded-2xl border border-border bg-surface-sunken p-10 lg:block">
          <div className="absolute inset-0 bg-[radial-gradient(30rem_20rem_at_80%_0%,hsl(var(--primary)/0.08),transparent_60%)]" />
          <div className="relative flex h-full flex-col">
            <div className="relative mx-auto mt-4 h-72 w-full max-w-sm">
              <div className="absolute left-0 top-8 w-[36%] -rotate-6"><BookCover template={covers[1]} /></div>
              <div className="absolute right-0 top-8 w-[36%] rotate-6"><BookCover template={covers[2]} /></div>
              <div className="absolute left-1/2 top-0 w-[42%] -translate-x-1/2"><BookCover template={covers[0]} className="shadow-lg" /></div>
            </div>
            <div className="mt-auto">
              <p className="font-serif text-2xl font-semibold leading-snug">Write in chapters. Download a book that looks published.</p>
              <ul className="mt-5 space-y-2.5 text-sm text-muted-foreground">
                {['Fourteen designs to start from', 'Saves as you type', 'EPUB, PDF and HTML downloads'].map((t) => (
                  <li key={t} className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-success" /> {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
