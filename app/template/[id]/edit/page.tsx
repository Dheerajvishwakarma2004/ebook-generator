'use client'

import { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import Link from 'next/link'
import {
  getTemplate,
  publishTemplate,
  unpublishTemplate,
  deleteTemplate,
  updateTemplate,
  getTemplateSuggestions,
  resolveSuggestion,
} from '@/lib/firestore'
import { DEFAULT_REVENUE_SHARE } from '@/lib/revenue'
import PayoutsNotice from '@/components/payouts-notice'
import { sanitizePatch, describePatch } from '@/lib/suggestion-patch'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import AppHeader from '@/components/app/app-header'
import AppFooter from '@/components/app/app-footer'
import EmptyState from '@/components/app/empty-state'
import Notice from '@/components/app/notice'
import { PageSkeleton } from '@/components/app/skeletons'
import { useConfirm } from '@/components/app/confirm-dialog'
import TemplatePreview from '@/components/template-preview'
import { isSigningOut } from '@/lib/sign-out'
import type { Template, TemplateSuggestion } from '@/lib/types'
import { ChevronLeft, ExternalLink, FileQuestion, MessageSquare, X } from 'lucide-react'

const STATUS_TONE = { pending: 'warning', approved: 'success', rejected: 'secondary' } as const
const fontName = (stack?: string) => (stack || 'Georgia').split(',')[0].replace(/['"]/g, '').trim()

export default function TemplateEditPage() {
  const router = useRouter()
  const params = useParams()
  const { user, loading: authLoading } = useAuth()
  const templateId = params.id as string

  const [template, setTemplate] = useState<Template | null>(null)
  const [loading, setLoading] = useState(true)
  const [publishing, setPublishing] = useState(false)
  const [tags, setTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [suggestions, setSuggestions] = useState<TemplateSuggestion[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirm()

  useEffect(() => {
    // Wait for auth to resolve; otherwise a page refresh bounces signed-in users to /login
    if (authLoading) return
    if (!user) {
      if (!isSigningOut()) router.replace(`/login?redirect=${encodeURIComponent(`/template/${templateId}/edit`)}`)
      return
    }

    const loadTemplate = async () => {
      try {
        const tmpl = await getTemplate(templateId)
        if (!tmpl) {
          setError('Template not found')
          return
        }
        if (tmpl.creatorId !== user.uid) {
          // Only the creator can edit or publish. Everyone else gets the read-only library page.
          router.replace(`/library/${templateId}`)
          return
        }
        setTemplate(tmpl)
        setTags(tmpl.tags || [])
        setSuggestions(await getTemplateSuggestions(templateId, user.uid))
      } catch {
        setError('Failed to load template')
      } finally {
        setLoading(false)
      }
    }

    loadTemplate()
  }, [user, authLoading, templateId, router])

  const handleAddTag = () => {
    if (tags.length >= 20) return
    if (tagInput.trim() && !tags.includes(tagInput.trim())) {
      setTags([...tags, tagInput.trim()])
      setTagInput('')
    }
  }

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag))
  }

  const handlePublish = async () => {
    if (!template) return
    setError('')
    setSuccess('')
    setPublishing(true)

    try {
      await updateTemplate(templateId, { tags })
      await publishTemplate(templateId, DEFAULT_REVENUE_SHARE)
      setSuccess('Template published. It now appears in the library.')
      setTemplate({ ...template, isPublished: true, revenuePercentage: DEFAULT_REVENUE_SHARE, tags })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to publish'
      setError(message)
    } finally {
      setPublishing(false)
    }
  }

  const handleUnpublish = async () => {
    if (!template) return
    setError('')
    setSuccess('')
    try {
      await unpublishTemplate(templateId)
      setTemplate({ ...template, isPublished: false })
      setSuccess('Template unpublished. It is hidden from the library.')
    } catch {
      setError('Could not unpublish the template')
    }
  }

  const handleDelete = async () => {
    if (!template || template.isPublished) return
    const ok = await confirm({
      title: 'Delete this template permanently?',
      description: 'Books that already use it keep their saved style. This cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
    })
    if (!ok) return
    try {
      await deleteTemplate(templateId)
      router.push('/dashboard')
    } catch {
      setError('Could not delete the template')
    }
  }

  const handleResolve = async (s: TemplateSuggestion, approve: boolean) => {
    if (!template) return
    setError('')
    setSuccess('')
    setBusyId(s.id)
    try {
      await resolveSuggestion(template, s, approve)
      const refreshed = await getTemplate(templateId)
      if (refreshed) setTemplate(refreshed)
      setSuggestions((list) =>
        list.map((x) => (x.id === s.id ? { ...x, status: approve ? 'approved' : 'rejected', resolvedAt: Date.now() } : x))
      )
      setSuccess(approve ? 'Suggestion approved and applied.' : 'Suggestion rejected.')
    } catch {
      setError('Could not update the suggestion')
    } finally {
      setBusyId(null)
    }
  }

  if (authLoading || loading) {
    return <PageSkeleton label="Loading template" />
  }

  if (error && !template) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <AppHeader />
        <main id="main" className="mx-auto flex w-full max-w-content flex-1 items-center px-4 py-16 sm:px-6 lg:px-8">
          <EmptyState
            className="w-full"
            icon={<FileQuestion />}
            title={error}
            description="It may have been deleted. Your other templates are on the dashboard."
            actions={<Button onClick={() => router.push('/dashboard')}>Back to Dashboard</Button>}
          />
        </main>
      </div>
    )
  }

  if (!template) return null
  const pendingCount = suggestions.filter((s) => s.status === 'pending').length

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      {confirmDialog}
      <main id="main" className="mx-auto w-full max-w-content flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <Link href="/dashboard" className="link-quiet -ml-1 px-1">
          <ChevronLeft aria-hidden="true" className="h-4 w-4" /> Dashboard
        </Link>

        <div className="mt-3">
          <p className="type-eyebrow mb-2">Your template</p>
          <h1 className="type-h1 break-words">{template.name}</h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">{template.description}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge variant={template.isPublished ? 'success' : 'warning'}>{template.isPublished ? 'Published' : 'Draft'}</Badge>
            <Badge variant="outline">{template.usageCount} uses</Badge>
            {template.version ? <Badge variant="outline">Version {template.version}</Badge> : null}
          </div>
        </div>

        <div className="mt-6 space-y-3">
          {error && <Notice tone="error" role="alert">{error}</Notice>}
          {success && <Notice tone="success" role="status">{success}</Notice>}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
          <div className="min-w-0 space-y-6">
            <section aria-labelledby="tpl-preview" className="surface-card p-5 sm:p-6">
              <h2 id="tpl-preview" className="mb-4 font-serif text-xl font-semibold">Template Preview</h2>
              <TemplatePreview template={template} />
              <dl className="mt-6 grid gap-4 border-t border-border pt-5 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-muted-foreground">Cover Style</dt>
                  <dd className="mt-0.5 font-medium capitalize">{template.coverStyle}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Fonts</dt>
                  <dd className="mt-0.5 font-medium">Heading: {fontName(template.fonts.heading)}</dd>
                  <dd className="font-medium">Body: {fontName(template.fonts.body)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Accent Color</dt>
                  <dd className="mt-0.5 flex items-center gap-2 font-medium">
                    <span aria-hidden="true" className="h-5 w-5 rounded-full border border-black/10" style={{ backgroundColor: template.accentColor }} />
                    {template.accentColor}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Suggestions (creator only, this page redirects everyone else) */}
            <section aria-labelledby="tpl-suggestions" className="surface-card p-5 sm:p-6">
              <h2 id="tpl-suggestions" className="font-serif text-xl font-semibold text-foreground">
                Suggestions ({pendingCount} pending)
              </h2>
              {suggestions.length === 0 ? (
                <div className="mt-4 flex items-start gap-3 rounded-lg bg-surface-sunken p-4 text-sm text-muted-foreground">
                  <MessageSquare aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  Other users can suggest changes from the library page once this template is published.
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {suggestions.map((s) => {
                    const changes = describePatch(sanitizePatch(s.patch))
                    return (
                      <li key={s.id} className="rounded-lg border border-border p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold text-foreground">{s.title}</p>
                            <p className="text-xs text-muted-foreground">by {s.suggestedByName || 'Anonymous'}</p>
                          </div>
                          <Badge variant={STATUS_TONE[s.status as keyof typeof STATUS_TONE] ?? 'secondary'} className="capitalize">{s.status}</Badge>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{s.description}</p>
                        {s.changes && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{s.changes}</p>}
                        {changes.length > 0 && (
                          <div className="mt-3 rounded-md bg-surface-sunken p-3">
                            <p className="text-xs font-semibold text-foreground">Ready-to-apply changes</p>
                            <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
                              {changes.map((c) => (
                                <li key={c}>{c}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {s.status === 'pending' && (
                          <div className="mt-4 flex flex-wrap gap-2">
                            <Button size="sm" disabled={busyId === s.id} onClick={() => handleResolve(s, true)}>
                              {changes.length > 0 ? 'Approve and apply' : 'Approve'}
                            </Button>
                            <Button size="sm" variant="outline" disabled={busyId === s.id} onClick={() => handleResolve(s, false)}>
                              Reject
                            </Button>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>

          <aside className="space-y-4">
            <section aria-labelledby="tpl-publish" className="surface-card space-y-5 p-5 sm:p-6 lg:sticky lg:top-24">
              <h2 id="tpl-publish" className="font-serif text-xl font-semibold text-foreground">Publish Settings</h2>

              {template.isPublished ? (
                <>
                  <Notice tone="success" title="Published">
                    <p>Your template is live in the library.</p>
                    <Link href={`/library/${template.id}`} className="mt-1 inline-flex min-h-11 items-center gap-1 font-medium underline-offset-4 hover:underline sm:min-h-0">
                      View in library <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                    </Link>
                  </Notice>
                  <Button onClick={handleUnpublish} variant="outline" className="w-full">
                    Unpublish
                  </Button>
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="tpl-tag-input" className="field-label">Tags</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        id="tpl-tag-input"
                        maxLength={40}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            handleAddTag()
                          }
                        }}
                        placeholder="Add tag..."
                        className="field-control"
                      />
                      <Button onClick={handleAddTag} variant="outline" className="shrink-0">Add</Button>
                    </div>
                    <p className="field-hint">Tags help writers find your template in the library search.</p>
                    {tags.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {tags.map((tag) => (
                          <li key={tag}>
                            <button
                              type="button"
                              aria-label={`Remove tag ${tag}`}
                              onClick={() => handleRemoveTag(tag)}
                              className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-surface-sunken sm:min-h-9 pl-3 pr-2 text-sm font-medium text-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
                            >
                              {tag} <X aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <Button onClick={handlePublish} disabled={publishing} size="lg" className="w-full">
                    {publishing ? 'Publishing...' : 'Publish Template'}
                  </Button>
                </>
              )}

              <PayoutsNotice compact />

              {!template.isPublished && (
                <div className="border-t border-border pt-4">
                  <Button onClick={handleDelete} variant="ghost-danger" className="w-full">
                    Delete template
                  </Button>
                  <p className="field-hint text-center">Only drafts can be deleted. Unpublish first.</p>
                </div>
              )}
            </section>
          </aside>
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
