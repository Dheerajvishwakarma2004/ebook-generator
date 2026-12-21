'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  BookOpenText,
  CloudCheck,
  Download,
  FileCode2,
  FileText,
  LayoutTemplate,
  MessageSquarePlus,
  Move,
  PenLine,
  Printer,
  Tablet,
  Users,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { templates } from '@/lib/templates'
import { DEFAULT_REVENUE_SHARE, PAYOUTS_FUTURE_MESSAGE } from '@/lib/revenue'
import AppHeader from '@/components/app/app-header'
import AppFooter from '@/components/app/app-footer'
import TemplateCard from '@/components/template-card'
import BookCover from '@/components/book-cover'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const categories = ['All', ...Array.from(new Set(templates.map((t) => t.category)))]
const SHOWCASE_COUNT = 12 // fills 2, 3 and 4 column grids evenly
const byId = (id: string) => templates.find((t) => t.id === id)!

const STEPS = [
  { icon: LayoutTemplate, title: 'Pick a template', body: 'Fourteen designs for novels, memoirs, cookbooks, manuals and more. Each one sets fonts, cover and chapter style.' },
  { icon: PenLine, title: 'Write in chapters', body: 'Plain text with a few markers for headings, lists and emphasis. Reorder chapters and move cover text where you want it.' },
  { icon: Download, title: 'Download your book', body: 'Save & Compile shows the typeset book. Download EPUB or HTML, or print a 6 x 9 in PDF from the browser.' },
]

const FEATURES = [
  { icon: BookOpenText, title: 'A quiet place to write', body: 'One column for your chapters, the typeset book beside it. No toolbars to learn.' },
  { icon: CloudCheck, title: 'Saved as you go', body: 'Your book saves itself every 30 seconds and when you switch tabs. The header always says when.' },
  { icon: Move, title: 'Cover layout control', body: 'Drag the title, subtitle and author on the cover, or nudge them with the arrow keys.' },
  { icon: FileCode2, title: 'Templates from LaTeX', body: 'Creators can paste a LaTeX outline (chapters, sections, lists) and get a template with a live preview.' },
  { icon: MessageSquarePlus, title: 'Suggestions, not edits', body: 'Anyone can propose a change to a community template. The creator approves or rejects it.' },
  { icon: Users, title: 'A shared library', body: 'Publish your own designs for other writers and see how many people have used them.' },
]

const FORMATS = [
  { icon: Tablet, name: 'EPUB 3', detail: 'For Kindle, Apple Books, Kobo and other e-readers. Checked against epubcheck with no errors or warnings.' },
  { icon: Printer, name: 'PDF', detail: 'Print-ready 6 x 9 in pages with page numbers; every chapter starts on a new page.' },
  { icon: FileText, name: 'HTML', detail: 'One self-contained file with the styles embedded, ready to host or send.' },
]

export default function Home() {
  const { isAuthenticated, loading } = useAuth()
  const [activeCategory, setActiveCategory] = useState('All')

  const filtered = activeCategory === 'All' ? templates.slice(0, SHOWCASE_COUNT) : templates.filter((t) => t.category === activeCategory)

  const hrefFor = (id: string) => {
    const target = `/editor?template=${encodeURIComponent(id)}`
    return isAuthenticated ? target : `/login?redirect=${encodeURIComponent(target)}`
  }

  const primaryCta = isAuthenticated ? (
    <Button asChild size="lg">
      <Link href="/dashboard">
        Go to your dashboard <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  ) : (
    <Button asChild size="lg">
      <Link href="/signup">
        Start writing for free <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  )

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />

      <main id="main">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_30rem_at_85%_-10%,hsl(var(--primary)/0.08),transparent_60%),radial-gradient(40rem_24rem_at_-10%_110%,hsl(var(--highlight)/0.08),transparent_60%)]"
          />
          <div className="relative mx-auto grid max-w-content items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:px-8 lg:pb-24 lg:pt-20">
            <div className="max-w-xl">
              <p className="type-eyebrow mb-4">Write · Design · Publish</p>
              <h1 className="type-display">Write the book. We&apos;ll make it look published.</h1>
              <p className="type-lead mt-5">
                Choose a professionally designed template, write your chapters in plain text, and download a print-ready
                PDF, an EPUB for e-readers or an HTML file. No design or code skills needed.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                {loading ? <span className="h-12 w-56 animate-pulse rounded-md bg-muted" /> : primaryCta}
                <Button asChild size="lg" variant="outline">
                  <Link href="/library">Browse templates</Link>
                </Button>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                {['14 built-in templates', 'EPUB, PDF and HTML', 'Free to start'].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-highlight" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            {/* Fanned stack of real cover previews */}
            <div aria-hidden="true" className="relative mx-auto h-[300px] w-full max-w-[420px] sm:h-[380px] lg:h-[440px] lg:max-w-[480px]">
              <div className="absolute left-[2%] top-[14%] w-[38%] -rotate-[8deg]">
                <BookCover template={byId('modern-minimal')} />
              </div>
              <div className="absolute right-[2%] top-[14%] w-[38%] rotate-[7deg]">
                <BookCover template={byId('fantasy-saga')} />
              </div>
              <div className="absolute left-1/2 top-0 w-[46%] -translate-x-1/2">
                <BookCover template={byId('memoir')} className="shadow-lg" />
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-heading" className="mx-auto max-w-content px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="type-eyebrow mb-2">How it works</p>
            <h2 id="how-heading" className="type-h2">From blank page to finished file in one sitting</h2>
          </div>
          <ol className="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="surface-card relative p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <s.icon aria-hidden="true" className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold text-muted-foreground">Step {i + 1}</span>
                </div>
                <h3 className="mt-4 font-serif text-xl font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Template showcase */}
        <section aria-labelledby="templates-heading" className="border-y border-border bg-surface-sunken">
          <div className="mx-auto max-w-content px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <p className="type-eyebrow mb-2">Templates</p>
                <h2 id="templates-heading" className="type-h2">Designed like real books</h2>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                  Every cover below is drawn in the template&apos;s own fonts and colours.{' '}
                  {isAuthenticated ? 'Pick one to start a new book.' : 'Pick one and sign in to start writing.'}
                </p>
              </div>
              <Link href="/library" className="link-quiet text-primary hover:text-primary">
                See all {templates.length} templates <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>

            {/* Category filter: wrapping chips from sm, a select on phones (no sideways scrolling) */}
            <div className="mt-8">
              <label htmlFor="home-category" className="sr-only">Template category</label>
              <select
                id="home-category"
                value={activeCategory}
                onChange={(e) => setActiveCategory(e.target.value)}
                className="field-control sm:hidden"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>{c === 'All' ? 'All categories' : c}</option>
                ))}
              </select>
              <div role="group" aria-label="Template category" className="hidden flex-wrap gap-2 sm:flex">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={activeCategory === cat}
                    onClick={() => setActiveCategory(cat)}
                    className={cn(
                      'inline-flex h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors',
                      activeCategory === cat
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground'
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
              {filtered.map((template) => (
                <TemplateCard key={template.id} template={template} href={hrefFor(template.id)} cta="Start with this" />
              ))}
            </div>
            {activeCategory === 'All' && (
              <div className="mt-10 flex justify-center">
                <Button asChild variant="outline">
                  <Link href="/library">Browse the full library</Link>
                </Button>
              </div>
            )}
          </div>
        </section>

        {/* Features */}
        <section aria-labelledby="features-heading" className="mx-auto max-w-content px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="type-eyebrow mb-2">Features</p>
            <h2 id="features-heading" className="type-h2">Everything a short book needs, nothing it doesn&apos;t</h2>
          </div>
          <div className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="flex gap-4">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-card text-primary shadow-xs">
                  <f.icon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="type-h3">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Export formats */}
        <section aria-labelledby="formats-heading" className="border-t border-border bg-card">
          <div className="mx-auto max-w-content px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
            <div className="max-w-2xl">
              <p className="type-eyebrow mb-2">Export</p>
              <h2 id="formats-heading" className="type-h2">One manuscript, three finished files</h2>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {FORMATS.map((f) => (
                <div key={f.name} className="rounded-lg border border-border bg-background p-6">
                  <f.icon aria-hidden="true" className="h-6 w-6 text-primary" />
                  <h3 className="mt-4 font-serif text-2xl font-semibold">{f.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Creators */}
        <section aria-labelledby="creators-heading" className="border-t border-border">
          <div className="mx-auto grid max-w-content items-center gap-10 px-4 py-16 sm:px-6 md:grid-cols-[1.2fr_1fr] lg:px-8 lg:py-20">
            <div>
              <p className="type-eyebrow mb-2">For designers</p>
              <h2 id="creators-heading" className="type-h2">Publish templates other writers can use</h2>
              <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground">
                Build a template visually or from LaTeX, publish it to the library and see how often it is used.
                Creators get a fixed {DEFAULT_REVENUE_SHARE}% revenue share perk.
              </p>
              <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Badge variant="soon">Coming soon</Badge>
                {PAYOUTS_FUTURE_MESSAGE}
              </p>
            </div>
            <div className="surface-card p-6">
              <ol className="space-y-4 text-sm">
                {['Design the cover, fonts and accent colour', 'Add sample chapters and publish', 'Review suggestions from other writers'].map((t, i) => (
                  <li key={t} className="flex items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold">{i + 1}</span>
                    {t}
                  </li>
                ))}
              </ol>
              <Button asChild variant="outline" className="mt-6 w-full">
                <Link href={isAuthenticated ? '/template-builder' : '/signup?redirect=%2Ftemplate-builder'}>Create a template</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="px-4 pb-16 sm:px-6 lg:px-8 lg:pb-24">
          <div className="mx-auto max-w-content overflow-hidden rounded-2xl bg-primary px-6 py-12 text-center text-primary-foreground sm:px-12 sm:py-16">
            <h2 className="font-serif text-3xl font-semibold sm:text-4xl">Your first chapter is a click away</h2>
            <p className="mx-auto mt-3 max-w-lg text-base text-primary-foreground/80">
              Create a free account, choose a template and start writing. You can download your book at any time.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="bg-card text-primary hover:bg-card/90">
                <Link href={isAuthenticated ? '/library' : '/signup'}>{isAuthenticated ? 'Choose a template' : 'Create your free account'}</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <AppFooter />
    </div>
  )
}
