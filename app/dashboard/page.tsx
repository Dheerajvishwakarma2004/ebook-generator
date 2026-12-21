'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/lib/auth-context'
import {
  getUserTemplates,
  getUserProjects,
  deleteUserProject,
  getPendingSuggestionCounts,
  getUserDraft,
  updateUserProject,
  createUserProject,
} from '@/lib/firestore'
import { isSigningOut } from '@/lib/sign-out'
import { templates as builtinTemplates } from '@/lib/templates'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import type { Template, UserProject } from '@/lib/types'
import PayoutsNotice from '@/components/payouts-notice'
import AppHeader from '@/components/app/app-header'
import AppFooter from '@/components/app/app-footer'
import PageHeader from '@/components/app/page-header'
import EmptyState from '@/components/app/empty-state'
import Notice from '@/components/app/notice'
import { PageSkeleton } from '@/components/app/skeletons'
import { useConfirm } from '@/components/app/confirm-dialog'
import BookCover, { type CoverSource } from '@/components/book-cover'
import { BookPlus, Copy, LayoutTemplate, Pencil, Plus, Trash2 } from 'lucide-react'

const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0)
const formatDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

function coverFor(project: UserProject): CoverSource {
  const builtin = builtinTemplates.find((t) => t.id === project.templateId)
  if (builtin) return builtin
  const style = (project.customizations as { style?: CoverSource } | undefined)?.style
  return style ?? { coverStyle: 'classic' }
}

export default function DashboardPage() {
  const router = useRouter()
  const { user, userProfile, loading: authLoading, refreshProfile } = useAuth()
  const [templates, setTemplates] = useState<Template[]>([])
  const [projects, setProjects] = useState<UserProject[]>([])
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState<Record<string, number>>({})
  const [hasDraft, setHasDraft] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [busyProject, setBusyProject] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const [activeTab, setActiveTab] = useState<'projects' | 'templates'>('projects')

  useEffect(() => {
    // Wait for auth to finish loading before checking
    if (authLoading) return

    if (!user) {
      // After an explicit sign-out the header sends the user home instead
      if (!isSigningOut()) router.push('/login')
      return
    }

    // The profile can be missing right after sign-up (auth event fires before it is written)
    if (!userProfile) {
      refreshProfile().catch(() => null)
    } else if (userProfile.onboardingCompleted === false) {
      router.replace('/onboarding')
      return
    }

    const loadData = async () => {
      setLoading(true)
      setLoadError('')
      try {
        const [userTemplates, userProjects, counts, draft] = await Promise.all([
          getUserTemplates(user.uid),
          getUserProjects(user.uid),
          getPendingSuggestionCounts(user.uid),
          getUserDraft(user.uid),
        ])
        setTemplates(userTemplates)
        setProjects(userProjects.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)))
        setPending(counts)
        setHasDraft(!!draft)
      } catch (error) {
        console.warn('Failed to load data (Firestore rules may not be deployed):', error)
        setLoadError('Could not load your projects and templates. Check your connection and reload the page.')
      } finally {
        setLoading(false)
      }
    }

    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the signed-in user or onboarding state changes
  }, [user, authLoading, router, userProfile?.onboardingCompleted])

  const handleDeleteProject = async (project: UserProject) => {
    const ok = await confirm({
      title: `Delete "${project.title || 'Untitled'}"?`,
      description: 'The book and all its chapters are removed from your account. This cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
    })
    if (!ok) return
    setDeleteError('')
    try {
      await deleteUserProject(project.id)
      setProjects((list) => list.filter((p) => p.id !== project.id))
    } catch {
      setDeleteError('Could not delete the project. Please try again.')
    }
  }

  const startRename = (project: UserProject) => {
    setDeleteError('')
    setRenaming(project.id)
    setRenameValue(project.title)
  }

  const handleRename = async (e: React.FormEvent, project: UserProject) => {
    e.preventDefault()
    const title = renameValue.trim()
    if (!title) {
      setDeleteError('A project title cannot be empty.')
      return
    }
    setBusyProject(project.id)
    try {
      await updateUserProject(project.id, { title: title.slice(0, 200) })
      setProjects((list) => list.map((p) => (p.id === project.id ? { ...p, title: title.slice(0, 200), updatedAt: Date.now() } : p)))
      setRenaming(null)
    } catch {
      setDeleteError('Could not rename the project. Please try again.')
    } finally {
      setBusyProject(null)
    }
  }

  const handleDuplicate = async (project: UserProject) => {
    if (!user) return
    setDeleteError('')
    setBusyProject(project.id)
    try {
      const copy = {
        title: `${project.title} (copy)`.slice(0, 200),
        author: project.author,
        subtitle: project.subtitle ?? '',
        chapters: project.chapters,
        customizations: project.customizations ?? {},
        elementPositions: project.elementPositions ?? {},
        templateSource: project.templateSource ?? 'builtin',
        status: 'draft' as const,
      }
      const id = await createUserProject(user.uid, project.templateId, copy)
      const now = Date.now()
      setProjects((list) => [{ ...copy, id, userId: user.uid, templateId: project.templateId, createdAt: now, updatedAt: now }, ...list])
    } catch {
      setDeleteError('Could not duplicate the project. Please try again.')
    } finally {
      setBusyProject(null)
    }
  }

  if (authLoading) {
    return <PageSkeleton label="Loading dashboard" />
  }

  if (!user) {
    return null
  }

  const published = templates.filter((t) => t.isPublished)
  const chapterCount = projects.reduce((n, p) => n + p.chapters.length, 0)
  const wordCount = projects.reduce((n, p) => n + p.chapters.reduce((m, c) => m + countWords(c.content || ''), 0), 0)
  const stats = [
    { label: 'Books', value: projects.length },
    { label: 'Chapters', value: chapterCount },
    { label: 'Words written', value: wordCount.toLocaleString() },
    { label: 'Published templates', value: published.length },
  ]
  const tabClass = (active: boolean) =>
    `inline-flex h-12 items-center gap-2 border-b-2 px-1 text-sm font-semibold transition-colors ${
      active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
    }`

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      {confirmDialog}
      <main id="main" className="mx-auto w-full max-w-content flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <PageHeader
          title="Dashboard"
          description={
            <p className="flex flex-wrap items-center gap-2">
              <span>Welcome, {userProfile?.displayName}</span>
              <Badge variant={userProfile?.accountType === 'premium' ? 'info' : 'secondary'}>
                {userProfile?.accountType === 'premium' ? 'Premium' : 'Free'} account
              </Badge>
            </p>
          }
          actions={
            <>
              <Button asChild variant="outline">
                <Link href="/template-builder">
                  <LayoutTemplate aria-hidden="true" /> Create template
                </Link>
              </Button>
              <Button asChild>
                <Link href="/library">
                  <BookPlus aria-hidden="true" /> New book
                </Link>
              </Button>
            </>
          }
        />

        <dl className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="surface-card px-4 py-4 sm:px-5">
              <dt className="text-xs font-medium text-muted-foreground">{s.label}</dt>
              <dd className="mt-1 font-serif text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">
                {loading ? <Skeleton className="h-8 w-12" /> : s.value}
              </dd>
            </div>
          ))}
        </dl>

        {hasDraft && (
          <Notice
            className="mt-6"
            title="You have an unsaved draft"
            action={
              <Button asChild size="sm" variant="soft" className="shrink-0">
                <Link href="/editor?draft=1">Resume unsaved draft</Link>
              </Button>
            }
          >
            A book that could not be saved to your account was kept on this device.
          </Notice>
        )}

        {loadError && (
          <Notice tone="error" role="alert" className="mt-6">{loadError}</Notice>
        )}

        <div className="mt-10 border-b border-border">
          <div className="flex gap-6" role="tablist" aria-label="Dashboard sections">
            <button role="tab" id="tab-projects" aria-controls="panel-projects" aria-selected={activeTab === 'projects'} onClick={() => setActiveTab('projects')} className={tabClass(activeTab === 'projects')}>
              My Projects ({projects.length})
            </button>
            <button role="tab" id="tab-templates" aria-controls="panel-templates" aria-selected={activeTab === 'templates'} onClick={() => setActiveTab('templates')} className={tabClass(activeTab === 'templates')}>
              My Templates ({templates.length})
            </button>
          </div>
        </div>

        <div className="pt-6">
          {loading ? (
            <div role="status" aria-label="Loading your books" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="surface-card flex gap-4 p-4">
                  <Skeleton className="h-28 w-[4.5rem] shrink-0" />
                  <div className="flex-1 space-y-2 pt-1">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                    <Skeleton className="h-3 w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : activeTab === 'projects' ? (
            <section id="panel-projects" role="tabpanel" aria-labelledby="tab-projects">
              <h2 className="sr-only">My Projects</h2>
              {deleteError && (
                <Notice tone="error" role="alert" className="mb-4">{deleteError}</Notice>
              )}

              {projects.length === 0 ? (
                <EmptyState
                  icon={<BookPlus />}
                  title="Start your first book"
                  description="Pick a template, write in chapters and download EPUB, PDF or HTML whenever you like."
                  actions={
                    <Button asChild>
                      <Link href="/library">Choose a template</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {projects.map((project) => {
                    const words = project.chapters.reduce((m, c) => m + countWords(c.content || ''), 0)
                    return (
                      <article key={project.id} data-testid="project-card" className="surface-card flex flex-col p-4 transition-shadow hover:shadow-md">
                        <div className="flex gap-4">
                          <Link href={`/editor?project=${project.id}`} tabIndex={-1} aria-hidden="true" className="w-[4.5rem] shrink-0">
                            <BookCover template={coverFor(project)} title={project.title || 'Untitled'} subtitle="" author={project.author} />
                          </Link>
                          <div className="min-w-0 flex-1">
                            {renaming === project.id ? (
                              <form onSubmit={(e) => handleRename(e, project)} className="space-y-2">
                                <label htmlFor={`rename-${project.id}`} className="field-label">New title</label>
                                <input
                                  id={`rename-${project.id}`}
                                  value={renameValue}
                                  onChange={(e) => setRenameValue(e.target.value)}
                                  maxLength={200}
                                  autoFocus
                                  className="field-control"
                                />
                                <div className="flex gap-2">
                                  <Button type="submit" size="sm" disabled={busyProject === project.id}>Save</Button>
                                  <Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
                                </div>
                              </form>
                            ) : (
                              <>
                                <h3 className="break-words font-serif text-lg font-semibold leading-snug">
                                  <Link href={`/editor?project=${project.id}`} className="hover:text-primary hover:underline">
                                    {project.title || 'Untitled'}
                                  </Link>
                                </h3>
                                <p className="mt-0.5 truncate text-sm text-muted-foreground">by {project.author}</p>
                                <p className="mt-2 text-xs text-muted-foreground">
                                  {project.chapters.length} {project.chapters.length === 1 ? 'chapter' : 'chapters'} · {words.toLocaleString()} {words === 1 ? 'word' : 'words'}
                                </p>
                                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                  <Badge variant={project.status === 'published' ? 'success' : 'secondary'} className="capitalize">{project.status}</Badge>
                                  {project.updatedAt ? <span>Edited {formatDate(project.updatedAt)}</span> : null}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="mt-4 flex flex-wrap items-center gap-1 border-t border-border pt-3">
                          <Button asChild size="sm" variant="soft" className="mr-auto">
                            <Link href={`/editor?project=${project.id}`} aria-label={`Open ${project.title}`}>
                              <Pencil aria-hidden="true" /> Open
                            </Link>
                          </Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => startRename(project)} aria-label={`Rename ${project.title}`}>
                            Rename
                          </Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => handleDuplicate(project)} disabled={busyProject === project.id} aria-label={`Duplicate ${project.title}`}>
                            <Copy aria-hidden="true" className="sm:hidden" /> <span className="hidden sm:inline">Duplicate</span>
                          </Button>
                          <Button type="button" size="sm" variant="ghost-danger" onClick={() => handleDeleteProject(project)} aria-label={`Delete ${project.title}`}>
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          ) : (
            <section id="panel-templates" role="tabpanel" aria-labelledby="tab-templates" className="space-y-6">
              <h2 className="sr-only">My Templates</h2>
              <section aria-labelledby="creator-stats" className="surface-card grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_1.2fr] lg:items-center" data-testid="creator-stats">
                <div>
                  <h3 id="creator-stats" className="font-serif text-xl font-semibold text-foreground">Creator stats</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {published.length} published {published.length === 1 ? 'template' : 'templates'},{' '}
                    {templates.reduce((n, t) => n + (t.isPublished ? t.usageCount || 0 : 0), 0)} uses by other people
                  </p>
                  <Button asChild className="mt-4">
                    <Link href="/template-builder"><Plus aria-hidden="true" /> Create Template</Link>
                  </Button>
                </div>
                <PayoutsNotice />
              </section>

              {templates.length === 0 ? (
                <EmptyState
                  icon={<LayoutTemplate />}
                  title="No templates yet"
                  description="Design a cover, fonts and sample chapters, then share it in the library for other writers."
                  actions={
                    <Button asChild variant="outline">
                      <Link href="/template-builder">Create your first template</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {templates.map((template) => (
                    <article key={template.id} className="surface-card flex gap-4 p-4 transition-shadow hover:shadow-md">
                      <div className="w-[4.5rem] shrink-0"><BookCover template={template} /></div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="break-words font-semibold leading-snug text-foreground">{template.name}</h3>
                          {(pending[template.id] ?? 0) > 0 && (
                            <Badge variant="default" className="shrink-0">
                              {pending[template.id]} suggestion{pending[template.id] === 1 ? '' : 's'}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{template.description}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <Badge variant={template.isPublished ? 'success' : 'warning'}>{template.isPublished ? 'Published' : 'Draft'}</Badge>
                          <span>{template.usageCount} uses</span>
                        </div>
                        <Link href={`/template/${template.id}/edit`} className="link-primary mt-auto inline-flex min-h-11 items-center pt-2 text-sm sm:min-h-9">
                          {template.isPublished ? 'Manage' : 'Edit and publish'}
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
