'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import { resolveTemplate, startProjectFromTemplate, type ResolvedTemplate } from '@/lib/template-source'
import { createSuggestion, getMySuggestions } from '@/lib/firestore'
import { COVER_STYLES } from '@/lib/compile-validate'
import type { Template, TemplateSuggestion } from '@/lib/types'
import TemplatePreview from '@/components/template-preview'
import { Button } from '@/components/ui/button'

const inputClass =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20'

export default function LibraryDetailPage() {
  const router = useRouter()
  const params = useParams()
  const id = params.id as string
  const { firebaseUser, userProfile, loading: authLoading } = useAuth()

  const [resolved, setResolved] = useState<ResolvedTemplate | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'signin'>('loading')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')

  const [mine, setMine] = useState<TemplateSuggestion[]>([])
  const [sTitle, setSTitle] = useState('')
  const [sDescription, setSDescription] = useState('')
  const [sChanges, setSChanges] = useState('')
  const [pName, setPName] = useState('')
  const [pDescription, setPDescription] = useState('')
  const [pColor, setPColor] = useState('')
  const [pCover, setPCover] = useState('')
  const [pTags, setPTags] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState('')

  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    const load = async () => {
      try {
        const r = await resolveTemplate(id)
        if (cancelled) return
        if (r) {
          setResolved(r)
          setState('ready')
        } else {
          // Community templates are only readable when signed in
          setState(firebaseUser ? 'missing' : /^[A-Za-z0-9]{10,40}$/.test(id) ? 'signin' : 'missing')
        }
      } catch {
        if (!cancelled) setState('missing')
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [id, authLoading, firebaseUser])

  const isUser = resolved?.source === 'user'
  const tpl = resolved?.template ?? null
  const community = isUser ? (tpl as Template) : null
  const isCreator = !!(firebaseUser && community && community.creatorId === firebaseUser.uid)
  const canSuggest = !!(firebaseUser && community && !isCreator && community.isPublished)

  const loadMine = useCallback(async () => {
    if (!firebaseUser || !resolved || resolved.source !== 'user') return
    setMine(await getMySuggestions(resolved.id, firebaseUser.uid))
  }, [firebaseUser, resolved])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the user's own suggestions once the template is known
    if (canSuggest) loadMine()
  }, [canSuggest, loadMine])

  const handleUse = async () => {
    if (!resolved) return
    if (!firebaseUser) {
      router.push(`/login?redirect=${encodeURIComponent(`/library/${id}`)}`)
      return
    }
    setError('')
    setStarting(true)
    try {
      const projectId = await startProjectFromTemplate(firebaseUser.uid, resolved)
      router.push(`/editor?project=${projectId}`)
    } catch (err) {
      console.error(err)
      setError('Could not create your project. Please try again.')
      setStarting(false)
    }
  }

  const handleSuggest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!firebaseUser || !community) return
    setError('')
    setSent('')
    setSending(true)
    try {
      const patch = {
        name: pName,
        description: pDescription,
        accentColor: pColor,
        coverStyle: pCover,
        tags: pTags.split(',').map((t) => t.trim()).filter(Boolean),
      }
      await createSuggestion(
        community,
        { uid: firebaseUser.uid, displayName: userProfile?.displayName ?? firebaseUser.displayName },
        { title: sTitle, description: sDescription, changes: sChanges, patch }
      )
      setSent('Suggestion sent. The creator can approve or reject it.')
      setSTitle('')
      setSDescription('')
      setSChanges('')
      setPName('')
      setPDescription('')
      setPColor('')
      setPCover('')
      setPTags('')
      await loadMine()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the suggestion')
    } finally {
      setSending(false)
    }
  }

  if (authLoading || state === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
      </div>
    )
  }

  if (state !== 'ready' || !resolved || !tpl) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-lg border border-border bg-card p-6 text-center">
          <p className="text-sm text-foreground">
            {state === 'signin' ? 'Sign in to view community templates.' : 'This template was not found or is not published.'}
          </p>
          <div className="mt-4 flex justify-center gap-3">
            {state === 'signin' && (
              <Button onClick={() => router.push(`/login?redirect=${encodeURIComponent(`/library/${id}`)}`)}>Sign in</Button>
            )}
            <Button variant="outline" className="bg-transparent" onClick={() => router.push('/library')}>
              Back to library
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <Link href="/library" className="text-xs font-medium text-muted-foreground hover:text-foreground">
          &larr; Library
        </Link>

        <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_320px]">
          <div>
            <h1 className="text-3xl font-bold text-foreground">{tpl.name}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{tpl.description}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-foreground/10 px-2.5 py-1">{tpl.category}</span>
              <span className="rounded-full bg-foreground/10 px-2.5 py-1 capitalize">{tpl.coverStyle} cover</span>
              {community ? (
                <>
                  <span className="rounded-full bg-foreground/10 px-2.5 py-1">by {community.creatorName || 'Anonymous'}</span>
                  <span className="rounded-full bg-foreground/10 px-2.5 py-1">{community.usageCount || 0} uses</span>
                  {community.source && community.source !== 'builder' && (
                    <span className="rounded-full bg-foreground/10 px-2.5 py-1 uppercase">{community.source}</span>
                  )}
                  {(community.tags || []).map((t) => (
                    <span key={t} className="rounded-full border border-border px-2.5 py-1">{t}</span>
                  ))}
                </>
              ) : (
                <span className="rounded-full bg-foreground/10 px-2.5 py-1">Built-in</span>
              )}
            </div>

            <div className="mt-6 rounded-xl border border-border bg-card p-4">
              <TemplatePreview template={tpl} />
            </div>
          </div>

          <aside className="space-y-4">
            {error && (
              <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</div>
            )}
            <div className="rounded-lg border border-border bg-card p-5">
              <Button
                onClick={handleUse}
                disabled={starting}
                className="w-full bg-accent text-accent-foreground hover:bg-accent/90 disabled:opacity-50"
              >
                {starting ? 'Creating project...' : firebaseUser ? 'Use this template' : 'Sign in to use'}
              </Button>
              <p className="mt-2 text-xs text-muted-foreground">
                Creates a project in your account. You can change the text and, in the Layout tab, the position of
                the cover elements for your own copy.
              </p>
              {isCreator && (
                <Link
                  href={`/template/${resolved.id}/edit`}
                  className="mt-4 block text-center text-sm font-medium text-accent hover:underline"
                >
                  Manage your template
                </Link>
              )}
            </div>

            {community && !isCreator && (
              <div className="rounded-lg border border-border bg-card p-5">
                <h2 className="text-sm font-semibold text-foreground">Suggest changes</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Only the creator can edit or publish this template. Your suggestion is applied only if they approve it.
                </p>
                {!firebaseUser ? (
                  <Button variant="outline" className="mt-3 w-full bg-transparent" onClick={handleUse}>
                    Sign in to suggest
                  </Button>
                ) : canSuggest ? (
                  <form onSubmit={handleSuggest} className="mt-3 space-y-3">
                    <input className={inputClass} placeholder="Title" value={sTitle} onChange={(e) => setSTitle(e.target.value)} maxLength={100} required />
                    <textarea className={inputClass} placeholder="What should change and why?" rows={3} value={sDescription} onChange={(e) => setSDescription(e.target.value)} maxLength={1000} required />
                    <textarea className={inputClass} placeholder="Details (optional)" rows={2} value={sChanges} onChange={(e) => setSChanges(e.target.value)} maxLength={2000} />
                    <fieldset className="space-y-2 rounded-lg border border-border p-3">
                      <legend className="px-1 text-xs text-muted-foreground">Optional ready-to-apply changes</legend>
                      <input className={inputClass} placeholder="New name" value={pName} onChange={(e) => setPName(e.target.value)} maxLength={100} />
                      <input className={inputClass} placeholder="New description" value={pDescription} onChange={(e) => setPDescription(e.target.value)} maxLength={500} />
                      <div className="flex items-center gap-2">
                        <input type="color" aria-label="Accent colour" value={pColor || '#2563eb'} onChange={(e) => setPColor(e.target.value)} className="h-9 w-12 rounded border border-border" />
                        <span className="text-xs text-muted-foreground">{pColor ? pColor : 'Accent unchanged'}</span>
                        {pColor && (
                          <button type="button" className="text-xs underline" onClick={() => setPColor('')}>clear</button>
                        )}
                      </div>
                      <select className={inputClass} value={pCover} onChange={(e) => setPCover(e.target.value)} aria-label="Cover style">
                        <option value="">Cover style unchanged</option>
                        {COVER_STYLES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <input className={inputClass} placeholder="Tags, comma separated" value={pTags} onChange={(e) => setPTags(e.target.value)} />
                    </fieldset>
                    <Button type="submit" disabled={sending} className="w-full">
                      {sending ? 'Sending...' : 'Send suggestion'}
                    </Button>
                    {sent && <p className="text-xs text-green-400" role="status">{sent}</p>}
                  </form>
                ) : (
                  <p className="mt-3 text-xs text-muted-foreground">Suggestions are only open for published templates.</p>
                )}
                {mine.length > 0 && (
                  <ul className="mt-4 space-y-2 border-t border-border pt-3 text-xs">
                    {mine.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-2">
                        <span className="truncate text-foreground">{s.title}</span>
                        <span className="rounded-full bg-foreground/10 px-2 py-0.5 capitalize">{s.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}
