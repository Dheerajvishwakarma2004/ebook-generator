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
import { MAX_REVENUE_SHARE, REVENUE_ESTIMATE_LABEL, AD_REVENUE_PER_USE_USD, estimateEarnings } from '@/lib/revenue'
import { sanitizePatch, describePatch } from '@/lib/suggestion-patch'
import { Button } from '@/components/ui/button'
import type { Template, TemplateSuggestion } from '@/lib/types'

export default function TemplateEditPage() {
  const router = useRouter()
  const params = useParams()
  const { firebaseUser, loading: authLoading } = useAuth()
  const templateId = params.id as string

  const [template, setTemplate] = useState<Template | null>(null)
  const [loading, setLoading] = useState(true)
  const [publishing, setPublishing] = useState(false)
  const [revenuePercentage, setRevenuePercentage] = useState(30)
  const [tags, setTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [suggestions, setSuggestions] = useState<TemplateSuggestion[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    // Wait for auth to resolve; otherwise a page refresh bounces signed-in users to /login
    if (authLoading) return
    if (!firebaseUser) {
      router.replace(`/login?redirect=${encodeURIComponent(`/template/${templateId}/edit`)}`)
      return
    }

    const loadTemplate = async () => {
      try {
        const tmpl = await getTemplate(templateId)
        if (!tmpl) {
          setError('Template not found')
          return
        }
        if (tmpl.creatorId !== firebaseUser.uid) {
          // Only the creator can edit or publish. Everyone else gets the read-only library page.
          router.replace(`/library/${templateId}`)
          return
        }
        setTemplate(tmpl)
        setRevenuePercentage(Math.min(tmpl.revenuePercentage, MAX_REVENUE_SHARE))
        setTags(tmpl.tags || [])
        setSuggestions(await getTemplateSuggestions(templateId, firebaseUser.uid))
      } catch {
        setError('Failed to load template')
      } finally {
        setLoading(false)
      }
    }

    loadTemplate()
  }, [firebaseUser, authLoading, templateId, router])

  const handleAddTag = () => {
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
      if (!Number.isFinite(revenuePercentage)) throw new Error('Enter a revenue share between 0 and ' + MAX_REVENUE_SHARE)
      await updateTemplate(templateId, { tags })
      await publishTemplate(templateId, revenuePercentage)
      setSuccess('Template published. It now appears in the library.')
      setTemplate({ ...template, isPublished: true, revenuePercentage, tags })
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
    if (!window.confirm('Delete this template permanently?')) return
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
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent mx-auto" />
          <p className="mt-4 text-sm text-muted-foreground">Loading template...</p>
        </div>
      </div>
    )
  }

  if (error && !template) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="rounded-lg border border-border bg-card p-6 text-center max-w-md">
          <p className="text-destructive">{error}</p>
          <Button onClick={() => router.push('/dashboard')} className="mt-4">
            Back to Dashboard
          </Button>
        </div>
      </div>
    )
  }

  if (!template) return null

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground">{template.name}</h1>
          <p className="mt-2 text-muted-foreground">{template.description}</p>
          <div className="mt-4 flex items-center gap-3">
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
              template.isPublished
                ? 'bg-green-500/10 text-green-400'
                : 'bg-yellow-500/10 text-yellow-400'
            }`}>
              {template.isPublished ? '✓ Published' : 'Draft'}
            </span>
            <span className="text-xs text-muted-foreground">
              {template.usageCount} uses
            </span>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-6 rounded-lg bg-green-500/10 p-4 text-sm text-green-400">
            {success}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Template Preview Card */}
            <div className="rounded-lg border border-border bg-card p-6">
              <h2 className="text-lg font-semibold text-foreground mb-4">Template Preview</h2>
              <div className="rounded-lg bg-[#e0e0e0] p-4">
                <div className="bg-white rounded p-4 text-center" style={{ aspectRatio: '2/3' }}>
                  <p className="text-sm font-semibold text-foreground">{template.defaultContent.title}</p>
                  <p className="text-xs text-muted-foreground mt-2">{template.defaultContent.author}</p>
                </div>
              </div>
            </div>

            {/* Template Details */}
            <div className="rounded-lg border border-border bg-card p-6 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground mb-2">Cover Style</h3>
                <p className="text-sm text-muted-foreground capitalize">{template.coverStyle}</p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground mb-2">Fonts</h3>
                <p className="text-sm text-muted-foreground">
                  Heading: {template.fonts.heading}
                </p>
                <p className="text-sm text-muted-foreground">
                  Body: {template.fonts.body}
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground mb-2">Accent Color</h3>
                <div className="flex items-center gap-2">
                  <div
                    className="h-8 w-8 rounded-lg border border-border"
                    style={{ backgroundColor: template.accentColor }}
                  />
                  <p className="text-sm text-muted-foreground">{template.accentColor}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Suggestions (creator only, this page redirects everyone else) */}
          <div className="lg:col-span-2 lg:row-start-2 space-y-4 rounded-lg border border-border bg-card p-6">
            <h2 className="text-lg font-semibold text-foreground">
              Suggestions ({suggestions.filter((s) => s.status === 'pending').length} pending)
            </h2>
            {suggestions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Other users can suggest changes from the library page once this template is published.
              </p>
            ) : (
              <ul className="space-y-3">
                {suggestions.map((s) => {
                  const changes = describePatch(sanitizePatch(s.patch))
                  return (
                    <li key={s.id} className="rounded-lg border border-border p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-foreground">{s.title}</p>
                          <p className="text-xs text-muted-foreground">by {s.suggestedByName || 'Anonymous'}</p>
                        </div>
                        <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-xs capitalize">{s.status}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{s.description}</p>
                      {s.changes && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{s.changes}</p>}
                      {changes.length > 0 && (
                        <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">
                          {changes.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      )}
                      {s.status === 'pending' && (
                        <div className="mt-3 flex gap-2">
                          <Button size="sm" disabled={busyId === s.id} onClick={() => handleResolve(s, true)}>
                            {changes.length > 0 ? 'Approve and apply' : 'Approve'}
                          </Button>
                          <Button size="sm" variant="outline" className="bg-transparent" disabled={busyId === s.id} onClick={() => handleResolve(s, false)}>
                            Reject
                          </Button>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* Publish Sidebar */}
          <div className="lg:col-span-1 lg:row-span-2 lg:row-start-1 lg:col-start-3">
            <div className="rounded-lg border border-border bg-card p-6 sticky top-6 space-y-4">
              <h2 className="text-lg font-semibold text-foreground">Publish Settings</h2>

              {template.isPublished ? (
                <>
                <div className="rounded-lg bg-green-500/10 p-4">
                  <p className="text-sm font-semibold text-green-400">Published</p>
                  <p className="text-xs text-green-600 mt-1">
                    Your template is live in the library. Revenue share: {template.revenuePercentage}%.
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Estimated earnings so far: ${estimateEarnings(template.usageCount, template.revenuePercentage).toFixed(2)} ({REVENUE_ESTIMATE_LABEL.toLowerCase()})
                  </p>
                  <Link href={`/library/${template.id}`} className="mt-2 block text-xs font-medium text-accent hover:underline">
                    View in library
                  </Link>
                </div>
                <Button onClick={handleUnpublish} variant="outline" className="w-full bg-transparent">
                  Unpublish
                </Button>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                      Revenue Share (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={MAX_REVENUE_SHARE}
                      value={Number.isFinite(revenuePercentage) ? revenuePercentage : ''}
                      onChange={(e) => setRevenuePercentage(Math.min(MAX_REVENUE_SHARE, parseInt(e.target.value)))}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Your share of the ad revenue attributed to each use, from 0 to {MAX_REVENUE_SHARE}% (platform cap).
                      This is an estimate at about ${AD_REVENUE_PER_USE_USD.toFixed(2)} per use. Real ad payouts are not
                      connected yet, so no money is paid out.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                      Tags
                    </label>
                    <div className="flex gap-2 mb-2">
                      <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && handleAddTag()}
                        placeholder="Add tag..."
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                      <Button
                        onClick={handleAddTag}
                        variant="outline"
                        className="px-3 bg-transparent"
                      >
                        Add
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {tags.map((tag) => (
                        <button
                          key={tag}
                          onClick={() => handleRemoveTag(tag)}
                          className="rounded-full bg-foreground/10 px-3 py-1 text-xs font-medium text-foreground hover:bg-foreground/20 transition-colors"
                        >
                          {tag} ×
                        </button>
                      ))}
                    </div>
                  </div>

                  <Button
                    onClick={handlePublish}
                    disabled={publishing}
                    className="w-full bg-accent text-accent-foreground hover:bg-accent/90 disabled:opacity-50"
                  >
                    {publishing ? 'Publishing...' : 'Publish Template'}
                  </Button>
                </>
              )}

              {!template.isPublished && (
                <Button onClick={handleDelete} variant="outline" className="w-full bg-transparent text-destructive">
                  Delete template
                </Button>
              )}

              <Button
                onClick={() => router.push('/dashboard')}
                variant="outline"
                className="w-full"
              >
                Back to Dashboard
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
