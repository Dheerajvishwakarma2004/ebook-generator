'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import { templates as builtinTemplates } from '@/lib/templates'
import { getTemplatesLibrary } from '@/lib/firestore'
import type { Template } from '@/lib/types'
import TemplateCard from '@/components/template-card'
import { Button } from '@/components/ui/button'

type Sort = 'popular' | 'newest' | 'name'

export default function LibraryPage() {
  const router = useRouter()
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

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const communityIds = new Set(community.map((t) => t.id))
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
  }, [all, community, search, category, sort])

  const communityIds = new Set(community.map((t) => t.id))

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
          <Link href="/" className="text-lg font-bold text-foreground hover:text-accent">
            eBook Generator
          </Link>
          <nav className="flex flex-wrap items-center gap-2 sm:gap-3">
            {isAuthenticated ? (
              <Button variant="outline" className="bg-transparent" onClick={() => router.push('/dashboard')}>
                Dashboard
              </Button>
            ) : (
              <>
                <Button variant="outline" className="bg-transparent" onClick={() => router.push('/login?redirect=%2Flibrary')}>
                  Sign In
                </Button>
                <Button className="bg-accent text-accent-foreground hover:bg-accent/90" onClick={() => router.push('/signup?redirect=%2Flibrary')}>
                  Create Account
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-3xl font-bold text-foreground">Template library</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Use any template for your own book. Templates made by other users can be used but not edited or
          republished by you. If you have an idea for improvement, send the creator a suggestion.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, creator, description or tag"
            aria-label="Search templates"
            className="w-full max-w-xs rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Category"
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
          >
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            aria-label="Sort by"
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
          >
            <option value="popular">Most used</option>
            <option value="newest">Newest</option>
            <option value="name">Name</option>
          </select>
        </div>

        {!authLoading && !isAuthenticated && (
          <div className="mt-6 rounded-lg border border-accent/30 bg-accent/5 p-4 text-sm text-muted-foreground">
            Showing built-in templates. Sign in to see templates published by the community.
          </div>
        )}
        {loadError && (
          <div className="mt-6 rounded-lg bg-destructive/10 p-4 text-sm text-destructive" role="alert">
            {loadError}
          </div>
        )}
        {loading && <p className="mt-6 text-sm text-muted-foreground">Loading community templates...</p>}

        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((template) => (
            <div key={template.id} className="relative">
              <TemplateCard template={template} onSelect={(t) => router.push(`/library/${t.id}`)} />
              {communityIds.has(template.id) && (
                <span className="pointer-events-none absolute right-3 top-3 z-20 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white">
                  By {(template as Template).creatorName || 'Anonymous'} | {(template as Template).usageCount || 0} uses
                </span>
              )}
            </div>
          ))}
        </div>

        {visible.length === 0 && (
          <p className="py-16 text-center text-sm text-muted-foreground">No templates match your search.</p>
        )}
      </main>
    </div>
  )
}
