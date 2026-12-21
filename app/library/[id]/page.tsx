'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import { resolveTemplate, startProjectFromTemplate, type ResolvedTemplate } from '@/lib/template-source'
import { createSuggestion, getMySuggestions } from '@/lib/firestore'
import { COVER_STYLES } from '@/lib/compile-validate'
import type { Template, TemplateSuggestion } from '@/lib/types'
import { ChevronLeft, Lock, SearchX } from 'lucide-react'
import TemplatePreview from '@/components/template-preview'
import AppHeader from '@/components/app/app-header'
import AppFooter from '@/components/app/app-footer'
import EmptyState from '@/components/app/empty-state'
import Notice from '@/components/app/notice'
import { PageSkeleton } from '@/components/app/skeletons'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { uiFontFamily } from '@/lib/cover-fonts'

const SOURCE_LABEL: Record<string, string> = { latex: 'LaTeX', ai: 'Document import' }
const STATUS_TONE = { pending: 'warning', approved: 'success', rejected: 'secondary' } as const
const fontName = (stack?: string) => (stack || 'Georgia').split(',')[0].replace(/['"]/g, '').trim()

export default function LibraryDetailPage() {
  const router = useRouter()
  const params = useParams()
  const id = params.id as string
  const { user, userProfile, loading: authLoading } = useAuth()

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
          setState(user ? 'missing' : /^[A-Za-z0-9]{10,40}$/.test(id) ? 'signin' : 'missing')
        }
      } catch {
        if (!cancelled) setState('missing')
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [id, authLoading, user])

  const isUser = resolved?.source === 'user'
  const tpl = resolved?.template ?? null
  const community = isUser ? (tpl as Template) : null
  const isCreator = !!(user && community && community.creatorId === user.uid)
  const canSuggest = !!(user && community && !isCreator && community.isPublished)

  const loadMine = useCallback(async () => {
    if (!user || !resolved || resolved.source !== 'user') return
    setMine(await getMySuggestions(resolved.id, user.uid))
  }, [user, resolved])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the user's own suggestions once the template is known
    if (canSuggest) loadMine()
  }, [canSuggest, loadMine])

  const handleUse = async () => {
    if (!resolved) return
    if (!user) {
      router.push(`/login?redirect=${encodeURIComponent(`/library/${id}`)}`)
      return
    }
    setError('')
    setStarting(true)
    try {
      const projectId = await startProjectFromTemplate(user.uid, resolved)
      router.push(`/editor?project=${projectId}`)
    } catch (err) {
      console.error(err)
      setError('Could not create your project. Please try again.')
      setStarting(false)
    }
  }

  const handleSuggest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !community) return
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
        { uid: user.uid, displayName: userProfile?.displayName ?? user.displayName },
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
    return <PageSkeleton label="Loading template" />
  }

  if (state !== 'ready' || !resolved || !tpl) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <AppHeader />
        <main id="main" className="mx-auto flex w-full max-w-content flex-1 items-center px-4 py-16 sm:px-6 lg:px-8">
          <EmptyState
            className="w-full"
            icon={state === 'signin' ? <Lock /> : <SearchX />}
            title={state === 'signin' ? 'Sign in to view community templates.' : 'This template was not found or is not published.'}
            description={
              state === 'signin'
                ? 'Templates made by other writers are visible to signed-in members.'
                : 'It may have been unpublished by its creator. The library has plenty of others.'
            }
            actions={
              <>
                {state === 'signin' && (
                  <Button onClick={() => router.push(`/login?redirect=${encodeURIComponent(`/library/${id}`)}`)}>Sign in</Button>
                )}
                <Button variant="outline" onClick={() => router.push('/library')}>
                  Back to library
                </Button>
              </>
            }
          />
        </main>
        <AppFooter />
      </div>
    )
  }

  const meta: Array<[string, React.ReactNode]> = [
    ['Category', tpl.category],
    ['Cover style', <span key="c" className="capitalize">{tpl.coverStyle}</span>],
    ['Fonts', <span key="f"><span style={{ fontFamily: uiFontFamily(tpl.fonts?.heading) }}>{fontName(tpl.fonts?.heading)}</span> / {fontName(tpl.fonts?.body)}</span>],
    ['Accent', <span key="a" className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ background: tpl.accentColor }} />{tpl.accentColor}</span>],
    ...(community
      ? ([
          ['Uses', String(community.usageCount || 0)],
          ...(community.source && community.source !== 'builder' ? [['Made with', SOURCE_LABEL[community.source] ?? community.source] as [string, string]] : []),
        ] as Array<[string, React.ReactNode]>)
      : ([['Made by', 'Built-in']] as Array<[string, React.ReactNode]>)),
  ]

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      <main id="main" className="mx-auto w-full max-w-content flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <Link href="/library" className="link-quiet -ml-1 px-1">
          <ChevronLeft aria-hidden="true" className="h-4 w-4" /> Library
        </Link>

        <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-x-12">
          <div className="lg:col-start-1 lg:row-start-1">
            <p className="type-eyebrow mb-2">{community ? 'Community template' : 'Built-in template'}</p>
            <h1 className="type-h1 break-words">{tpl.name}</h1>
            {community && <p className="mt-2 text-sm text-muted-foreground">by {community.creatorName || 'Anonymous'}</p>}
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">{tpl.description}</p>
            {community && (community.tags || []).length > 0 && (
              <ul aria-label="Tags" className="mt-4 flex flex-wrap gap-2">
                {(community.tags || []).map((t) => (
                  <li key={t}><Badge variant="outline">{t}</Badge></li>
                ))}
              </ul>
            )}
          </div>

          <section aria-label="Preview" className="surface-card p-4 sm:p-6 lg:col-start-1 lg:row-span-2 lg:row-start-2">
            <TemplatePreview template={tpl} />
          </section>

          <aside className="space-y-4 lg:col-start-2 lg:row-start-1 lg:row-span-2">
            {error && <Notice tone="error" role="alert">{error}</Notice>}
            <div className="surface-card p-5 sm:p-6">
              <Button onClick={handleUse} disabled={starting} size="lg" className="w-full">
                {starting ? 'Creating project...' : user ? 'Use this template' : 'Sign in to use'}
              </Button>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Creates a book in your account with this design and its sample chapters. You can change all the text and
                move the cover elements in your copy.
              </p>
              <dl className="mt-5 divide-y divide-border border-t border-border text-sm">
                {meta.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-right font-medium text-foreground">{v}</dd>
                  </div>
                ))}
              </dl>
              {isCreator && (
                <Button asChild variant="outline" className="mt-4 w-full">
                  <Link href={`/template/${resolved.id}/edit`}>Manage your template</Link>
                </Button>
              )}
            </div>

            {community && !isCreator && (
              <div className="surface-card p-5 sm:p-6">
                <h2 className="font-serif text-xl font-semibold text-foreground">Suggest changes</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Only the creator can edit this template. Your suggestion is applied only if they approve it.
                </p>
                {!user ? (
                  <Button variant="outline" className="mt-4 w-full" onClick={handleUse}>
                    Sign in to suggest
                  </Button>
                ) : canSuggest ? (
                  <form onSubmit={handleSuggest} className="mt-4 space-y-4">
                    <div>
                      <label htmlFor="sg-title" className="field-label">Summary</label>
                      <input id="sg-title" className="field-control" placeholder="Title" value={sTitle} onChange={(e) => setSTitle(e.target.value)} maxLength={100} required />
                    </div>
                    <div>
                      <label htmlFor="sg-desc" className="field-label">What should change?</label>
                      <textarea id="sg-desc" className="field-control" placeholder="What should change and why?" rows={3} value={sDescription} onChange={(e) => setSDescription(e.target.value)} maxLength={1000} required />
                    </div>
                    <div>
                      <label htmlFor="sg-details" className="field-label">Details <span className="font-normal text-muted-foreground">(optional)</span></label>
                      <textarea id="sg-details" className="field-control" placeholder="Details (optional)" rows={2} value={sChanges} onChange={(e) => setSChanges(e.target.value)} maxLength={2000} />
                    </div>
                    <details className="group rounded-lg border border-border bg-surface-sunken/60">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3.5 text-sm font-medium">
                        Ready-to-apply changes <span className="text-xs font-normal text-muted-foreground group-open:hidden">optional</span>
                      </summary>
                      <fieldset className="space-y-3 border-t border-border p-3.5">
                        <legend className="sr-only">Optional ready-to-apply changes</legend>
                        <div>
                          <label htmlFor="sg-name" className="field-label">New name</label>
                          <input id="sg-name" className="field-control" placeholder="New name" value={pName} onChange={(e) => setPName(e.target.value)} maxLength={100} />
                        </div>
                        <div>
                          <label htmlFor="sg-pdesc" className="field-label">New description</label>
                          <input id="sg-pdesc" className="field-control" placeholder="New description" value={pDescription} onChange={(e) => setPDescription(e.target.value)} maxLength={500} />
                        </div>
                        <div>
                          <span className="field-label">Accent colour</span>
                          <div className="flex items-center gap-3">
                            <input type="color" aria-label="Accent colour" value={pColor || '#2563eb'} onChange={(e) => setPColor(e.target.value)} className="h-11 w-14 cursor-pointer rounded-md border border-input bg-card p-1" />
                            <span className="text-sm text-muted-foreground">{pColor ? pColor : 'Unchanged'}</span>
                            {pColor && (
                              <Button type="button" variant="ghost" size="sm" onClick={() => setPColor('')}>Clear</Button>
                            )}
                          </div>
                        </div>
                        <div>
                          <label htmlFor="sg-cover" className="field-label">Cover style</label>
                          <select id="sg-cover" className="field-control capitalize" value={pCover} onChange={(e) => setPCover(e.target.value)} aria-label="Cover style">
                            <option value="">Unchanged</option>
                            {COVER_STYLES.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="sg-tags" className="field-label">Tags</label>
                          <input id="sg-tags" className="field-control" placeholder="Tags, comma separated" value={pTags} onChange={(e) => setPTags(e.target.value)} />
                        </div>
                      </fieldset>
                    </details>
                    <Button type="submit" disabled={sending} className="w-full">
                      {sending ? 'Sending...' : 'Send suggestion'}
                    </Button>
                    {sent && <Notice tone="success" role="status">{sent}</Notice>}
                  </form>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">Suggestions are only open for published templates.</p>
                )}
                {mine.length > 0 && (
                  <div className="mt-5 border-t border-border pt-4">
                    <h3 className="text-sm font-semibold">Your suggestions</h3>
                    <ul className="mt-2 space-y-2 text-sm">
                      {mine.map((s) => (
                        <li key={s.id} className="flex items-center justify-between gap-2">
                          <span className="truncate text-foreground">{s.title}</span>
                          <Badge variant={STATUS_TONE[s.status as keyof typeof STATUS_TONE] ?? 'secondary'} className="capitalize">{s.status}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
