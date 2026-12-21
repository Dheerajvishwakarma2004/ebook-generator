'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Search, SearchX } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { templates as builtinTemplates } from '@/lib/templates'
import { getTemplatesLibrary } from '@/lib/firestore'
import type { Template } from '@/lib/types'
import TemplateCard from '@/components/template-card'
import AppHeader from '@/components/app/app-header'
import AppFooter from '@/components/app/app-footer'
import PageHeader from '@/components/app/page-header'
import EmptyState from '@/components/app/empty-state'
import Notice from '@/components/app/notice'
import { CardGridSkeleton } from '@/components/app/skeletons'
import { Button } from '@/components/ui/button'

type Sort = 'popular' | 'newest' | 'name'

export default function LibraryPage() {
  const { isAuthenticated, loading: authLoading } = useAuth()
  const [community, setCommunity] = useState<Template[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [sort, setSort] = useState<Sort>('popular')

  // Community templates are readable by signed-in users only (see firestore.rules)
  useEffect(() => {
    if (authLoading || !isAuthenticated) return
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setLoadError('')
      try {
        const list = await getTemplatesLibrary({ limitCount: 100 })
        if (!cancelled) setCommunity(list)
      } catch {
        if (!cancelled) setLoadError('Could not load community templates.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [authLoading, isAuthenticated])

  const all = useMemo(() => [...builtinTemplates, ...community], [community])
  const categories = useMemo(() => ['All', ...Array.from(new Set(all.map((t) => t.category))).sort()], [all])
  const communityIds = useMemo(() => new Set(community.map((t) => t.id)), [community])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = all.filter((t) => {
      if (category !== 'All' && t.category !== category) return false
      if (!q) return true
      const isCommunity = communityIds.has(t.id)
      const tags = isCommunity ? (t as Template).tags || [] : []
      const creator = isCommunity ? (t as Template).creatorName || '' : 'built-in'
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        creator.toLowerCase().includes(q) ||
        tags.some((tag) => tag.toLowerCase().includes(q))
      )
    })
    const uses = (t: { id: string }) => (communityIds.has(t.id) ? (t as Template).usageCount || 0 : 0)
    const created = (t: { id: string }) => (communityIds.has(t.id) ? (t as Template).createdAt || 0 : 0)
    return [...filtered].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'newest') return created(b) - created(a)
      return uses(b) - uses(a)
    })
  }, [all, communityIds, search, category, sort])

  const filtersActive = search.trim() !== '' || category !== 'All'

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />

      <main id="main" className="mx-auto w-full max-w-content flex-1 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <PageHeader
          eyebrow="Library"
          title="Template library"
          description={
            <p>
              Use any template for your own book. Community templates can be used but only edited by their creator; send
              them a suggestion if you have an idea.
            </p>
          }
        />

        {/* Filters */}
        <div className="sticky top-16 z-20 -mx-4 mt-8 border-y border-border bg-background/90 px-4 py-3 backdrop-blur-md sm:mx-0 sm:rounded-lg sm:border sm:px-3">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
            <div className="relative">
              <label htmlFor="library-search" className="sr-only">Search templates</label>
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="library-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, creator, description or tag"
                aria-label="Search templates"
                className="field-control pl-10"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:contents">
              <div>
                <label htmlFor="library-category" className="sr-only">Category</label>
                <select id="library-category" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className="field-control sm:w-44">
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="library-sort" className="sr-only">Sort by</label>
                <select id="library-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by" className="field-control sm:w-40">
                  <option value="popular">Most used</option>
                  <option value="newest">Newest</option>
                  <option value="name">Name</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-3">
          {!authLoading && !isAuthenticated && (
            <Notice
              action={
                <Link href="/login?redirect=%2Flibrary" className="link-primary inline-flex min-h-11 shrink-0 items-center text-sm sm:min-h-0">
                  Sign in
                </Link>
              }
            >
              Showing built-in templates. Sign in to see templates published by the community.
            </Notice>
          )}
          {loadError && (
            <Notice tone="error" role="alert">
              {loadError}
            </Notice>
          )}
        </div>

        <p className="mt-6 text-sm text-muted-foreground" aria-live="polite">
          {visible.length} {visible.length === 1 ? 'template' : 'templates'}
          {category !== 'All' ? ` in ${category}` : ''}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
          {visible.map((template) => {
            const isCommunity = communityIds.has(template.id)
            const tpl = template as Template
            return (
              <TemplateCard
                key={template.id}
                template={template}
                href={`/library/${template.id}`}
                cta="View details"
                creatorName={isCommunity ? tpl.creatorName || 'Anonymous' : undefined}
                usageCount={isCommunity ? tpl.usageCount || 0 : undefined}
              />
            )
          })}
        </div>

        {loading && (
          <div className="mt-10">
            <p className="mb-4 text-sm font-medium text-muted-foreground">Loading community templates...</p>
            <CardGridSkeleton count={4} label="Loading community templates" />
          </div>
        )}

        {visible.length === 0 && (
          <EmptyState
            className="mt-4"
            icon={<SearchX />}
            title="No templates match your search."
            description="Try a different word, or clear the filters to see every template."
            actions={
              filtersActive && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch('')
                    setCategory('All')
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        )}
      </main>

      <AppFooter />
    </div>
  )
}
