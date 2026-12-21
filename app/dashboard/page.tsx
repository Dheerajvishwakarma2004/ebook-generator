'use client'

import { useEffect, useRef, useState } from 'react'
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
import { logOut } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import type { Template, UserProject } from '@/lib/types'
import PayoutsNotice from '@/components/payouts-notice'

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
  const loggingOut = useRef(false)
  const [activeTab, setActiveTab] = useState<'projects' | 'templates'>('projects')

  useEffect(() => {
    // Wait for auth to finish loading before checking
    if (authLoading) return

    if (!user) {
      // After an explicit logout the handler sends the user home instead
      if (!loggingOut.current) router.push('/login')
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
    if (!window.confirm(`Delete "${project.title}"? This cannot be undone.`)) return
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

  const handleLogout = async () => {
    loggingOut.current = true
    try {
      await logOut()
      router.push('/')
    } catch (error) {
      loggingOut.current = false
      console.error('Logout error:', error)
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent mx-auto" />
          <p className="mt-4 text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return null
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Welcome, {userProfile?.displayName}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <div className="text-right">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                  {userProfile?.accountType === 'premium' ? '⭐ Premium' : 'Free'}
                </p>
              </div>
              <Link href="/library" className="text-sm font-medium text-muted-foreground hover:text-foreground">
                Library
              </Link>
              <Button
                onClick={handleLogout}
                variant="outline"
                className="text-xs font-semibold bg-transparent"
              >
                Sign out
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex gap-8" role="tablist" aria-label="Dashboard sections">
            <button
              role="tab"
              aria-selected={activeTab === 'projects'}
              onClick={() => setActiveTab('projects')}
              className={`border-b-2 px-1 py-4 text-sm font-semibold transition-colors ${
                activeTab === 'projects'
                  ? 'border-accent text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              My Projects ({projects.length})
            </button>
            <button
              role="tab"
              aria-selected={activeTab === 'templates'}
              onClick={() => setActiveTab('templates')}
              className={`border-b-2 px-1 py-4 text-sm font-semibold transition-colors ${
                activeTab === 'templates'
                  ? 'border-accent text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              My Templates ({templates.length})
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {loadError && (
          <p className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">{loadError}</p>
        )}
        {loading ? (
          <div className="text-center">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-accent mx-auto" />
            <p className="mt-4 text-sm text-muted-foreground">Loading...</p>
          </div>
        ) : activeTab === 'projects' ? (
          <div>
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-xl font-bold text-foreground">My Projects</h2>
              <div className="flex items-center gap-3">
                {hasDraft && (
                  <Link href="/editor?draft=1" className="text-sm font-medium text-accent hover:underline">
                    Resume unsaved draft
                  </Link>
                )}
                <Link href="/library">
                  <Button className="bg-accent text-accent-foreground hover:bg-accent/90">
                    New Project
                  </Button>
                </Link>
              </div>
            </div>
            {deleteError && (
              <p className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">{deleteError}</p>
            )}

            {projects.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-12 text-center">
                <p className="text-sm text-muted-foreground">
                  No projects yet. Start creating!
                </p>
                <Link href="/library">
                  <Button variant="outline" className="mt-4 bg-transparent">
                    Create Your First Project
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {projects.map((project) => (
                  <div key={project.id} data-testid="project-card" className="group rounded-lg border border-border bg-card p-4 transition-all hover:border-accent hover:shadow-lg">
                    {renaming === project.id ? (
                      <form onSubmit={(e) => handleRename(e, project)} className="space-y-2">
                        <label htmlFor={`rename-${project.id}`} className="block text-xs font-semibold text-muted-foreground">
                          New title
                        </label>
                        <input
                          id={`rename-${project.id}`}
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          maxLength={200}
                          autoFocus
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                        />
                        <div className="flex gap-2">
                          <Button type="submit" size="sm" disabled={busyProject === project.id}>Save</Button>
                          <Button type="button" size="sm" variant="outline" className="bg-transparent" onClick={() => setRenaming(null)}>
                            Cancel
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <Link href={`/editor?project=${project.id}`} className="block">
                        <h3 className="font-semibold text-foreground group-hover:text-accent">
                          {project.title || 'Untitled'}
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          by {project.author}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="rounded-full bg-foreground/10 px-2 py-1">
                            {project.chapters.length} {project.chapters.length === 1 ? 'chapter' : 'chapters'}
                          </span>
                          <span className="rounded-full bg-foreground/10 px-2 py-1">
                            {project.status}
                          </span>
                          {project.updatedAt ? (
                            <span>Edited {new Date(project.updatedAt).toLocaleDateString()}</span>
                          ) : null}
                        </div>
                      </Link>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                      <Link href={`/editor?project=${project.id}`} className="font-medium text-accent hover:underline" aria-label={`Open ${project.title}`}>
                        Open
                      </Link>
                      <button type="button" onClick={() => startRename(project)} className="text-muted-foreground hover:text-foreground" aria-label={`Rename ${project.title}`}>
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(project)}
                        disabled={busyProject === project.id}
                        className="text-muted-foreground hover:text-foreground disabled:opacity-50"
                        aria-label={`Duplicate ${project.title}`}
                      >
                        Duplicate
                      </button>
                      <button type="button" onClick={() => handleDeleteProject(project)} className="text-muted-foreground hover:text-destructive" aria-label={`Delete ${project.title}`}>
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-xl font-bold text-foreground">My Templates</h2>
              <Link href="/template-builder">
                <Button className="bg-accent text-accent-foreground hover:bg-accent/90">
                  Create Template
                </Button>
              </Link>
            </div>

            <section aria-labelledby="creator-stats" className="mb-6 rounded-lg border border-border bg-card p-4" data-testid="creator-stats">
              <h3 id="creator-stats" className="text-sm font-semibold text-foreground">Creator stats</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {templates.filter((t) => t.isPublished).length} published{' '}
                {templates.filter((t) => t.isPublished).length === 1 ? 'template' : 'templates'},{' '}
                {templates.reduce((n, t) => n + (t.isPublished ? t.usageCount || 0 : 0), 0)} uses by other people
              </p>
              <div className="mt-3">
                <PayoutsNotice />
              </div>
            </section>

            {templates.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-12 text-center">
                <p className="text-sm text-muted-foreground">
                  No templates yet. Create one and share it in the library.
                </p>
                <Link href="/template-builder">
                  <Button variant="outline" className="mt-4 bg-transparent">
                    Create Your First Template
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {templates.map((template) => (
                  <div key={template.id} className="group rounded-lg border border-border bg-card p-4 transition-all hover:border-accent hover:shadow-lg">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-foreground">{template.name}</h3>
                      {(pending[template.id] ?? 0) > 0 && (
                        <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-foreground">
                          {pending[template.id]} suggestion{pending[template.id] === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {template.description}
                    </p>
                    <div className="mt-4 flex items-center justify-between text-xs">
                      <div className="flex gap-2">
                        <span className="rounded-full bg-foreground/10 px-2 py-1">
                          {template.usageCount} uses
                        </span>
                        <span className={`rounded-full px-2 py-1 ${
                          template.isPublished
                            ? 'bg-green-500/10 text-green-400'
                            : 'bg-yellow-500/10 text-yellow-400'
                        }`}>
                          {template.isPublished ? 'Published' : 'Draft'}
                        </span>
                      </div>
                    </div>
                    <Link href={`/template/${template.id}/edit`} className="mt-3 inline-block text-xs font-medium text-accent hover:underline">
                      {template.isPublished ? 'Manage' : 'Edit and publish'}
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
