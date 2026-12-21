'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import type { EBook } from '@/lib/templates'
import {
  saveUserDraft,
  getUserDraft,
  getUserProject,
  createUserProject,
  updateUserProject,
  clearUserDraft,
} from '@/lib/firestore'
import { repairChapters, resolveProjectTemplate, resolveTemplate, type ResolvedTemplate } from '@/lib/template-source'
import { cleanPositions, type Positions } from '@/lib/positions'
import { bookPayload, compilePreview, downloadExport, type ExportFormat } from '@/lib/ebook/client'
import EditorPanel from '@/components/editor-panel'
import PreviewPanel from '@/components/preview-panel'
import { CompileButton, ExportMenu } from '@/components/action-bar'
import LayoutEditor from '@/components/layout-editor'
import EmptyState from '@/components/app/empty-state'
import { useConfirm } from '@/components/app/confirm-dialog'
import { LogoMark } from '@/components/app/logo'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { isSigningOut } from '@/lib/sign-out'
import { AlertCircle, ArrowLeft, Check, FileQuestion, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

const DEFAULT_TEMPLATE_ID = 'classic-novel'

function blankBook(templateId: string): EBook {
  return {
    title: 'My eBook',
    author: 'Author Name',
    subtitle: '',
    templateId,
    chapters: [{ id: '1', title: 'Chapter 1', content: 'Start writing here...' }],
  }
}

function EditorContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const templateParam = searchParams.get('template')
  const projectParam = searchParams.get('project')
  const draftParam = searchParams.get('draft')
  const { user, loading: authLoading } = useAuth()

  const [ebook, setEbook] = useState<EBook | null>(null)
  const [positions, setPositions] = useState<Positions>({})
  const [resolved, setResolved] = useState<ResolvedTemplate | null>(null)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [previewHtml, setPreviewHtml] = useState('')
  const [isCompiling, setIsCompiling] = useState(false)
  const [previewStale, setPreviewStale] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved')
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [exporting, setExporting] = useState<ExportFormat | null>(null)
  const [tab, setTab] = useState<'content' | 'layout'>('content')
  const [pane, setPane] = useState<'edit' | 'preview'>('edit')
  const [loadingBook, setLoadingBook] = useState(true)

  // Latest values for the auto-save timer, and a dirty flag so it only writes real changes
  const latest = useRef({ ebook, positions, projectId, resolved })
  const dirty = useRef(false)
  const loadedKey = useRef<string | null>(null)
  const creating = useRef(false)
  useEffect(() => {
    latest.current = { ebook, positions, projectId, resolved }
  }, [ebook, positions, projectId, resolved])

  const returnUrl = `/editor${searchParams.toString() ? `?${searchParams.toString()}` : ''}`
  useEffect(() => {
    if (!authLoading && !user && !isSigningOut()) {
      router.replace(`/login?redirect=${encodeURIComponent(returnUrl)}`)
    }
  }, [user, authLoading, router, returnUrl])

  // Load a project, a draft or a template. Runs once per distinct set of URL params.
  useEffect(() => {
    if (authLoading || !user) return
    const key = `${projectParam ?? ''}|${templateParam ?? ''}|${draftParam ?? ''}`
    if (loadedKey.current === key) return
    // A project we just created in this session already has its state in memory
    if (projectParam && projectParam === latest.current.projectId) {
      loadedKey.current = key
      return
    }
    loadedKey.current = key
    let cancelled = false
    let done = false

    const load = async () => {
      setLoadingBook(true)
      setError('')
      try {
        if (projectParam) {
          const project = await getUserProject(projectParam)
          if (!project || project.userId !== user.uid) {
            setError('Project not found')
            return
          }
          const savedStyle = (project.customizations as { style?: ResolvedTemplate['style'] } | undefined)?.style
          const tpl = await resolveProjectTemplate(project.templateId, savedStyle)
          if (cancelled) return
          setResolved(tpl)
          if (!tpl?.template) setNotice('The original template is no longer available. Your book keeps its saved style.')
          const repaired = repairChapters(project.chapters)
          if (repaired.changed) {
            // Older projects can have duplicate or blank chapter ids; store the fix
            updateUserProject(project.id, { chapters: repaired.chapters }).catch((err) =>
              console.error('Could not store repaired chapters:', err)
            )
          }
          setEbook({
            title: project.title,
            author: project.author,
            subtitle: project.subtitle,
            chapters: repaired.chapters,
            templateId: project.templateId,
          })
          setPositions(cleanPositions(project.elementPositions as Positions))
          setProjectId(project.id)
          return
        }

        if (draftParam) {
          const draft = await getUserDraft(user.uid)
          if (draft) {
            const tpl = draft.templateId ? await resolveTemplate(draft.templateId) : null
            if (cancelled) return
            setResolved(tpl)
            const repaired = repairChapters(draft.chapters)
            const book = { ...draft, chapters: repaired.chapters }
            if (repaired.changed) {
              saveUserDraft(user.uid, book).catch((err) => console.error('Could not store repaired draft:', err))
            }
            setEbook(book)
            setPositions({})
            setProjectId(null)
            setNotice('Resumed your saved draft.')
            return
          }
          setNotice('No saved draft was found, starting a new book.')
        }

        const wanted = templateParam ?? DEFAULT_TEMPLATE_ID
        const tpl = await resolveTemplate(wanted)
        if (cancelled) return
        if (!tpl || !tpl.template) {
          setNotice('That template is not available. Starting with the default template.')
          const fallback = await resolveTemplate(DEFAULT_TEMPLATE_ID)
          setResolved(fallback)
          setEbook(blankBook(DEFAULT_TEMPLATE_ID))
        } else {
          setResolved(tpl)
          const d = tpl.template.defaultContent
          setEbook({
            title: d.title,
            author: d.author,
            subtitle: d.subtitle,
            templateId: tpl.id,
            chapters: d.chapters.map((c) => ({ ...c })),
          })
        }
        setPositions({})
        setProjectId(null)
      } catch (err) {
        console.error('Editor load error:', err)
        setError('Could not load this project. Check your connection and try again.')
      } finally {
        done = true
        if (!cancelled) {
          dirty.current = false
          setLoadingBook(false)
        }
      }
    }
    load()
    return () => {
      cancelled = true
      // Allow the effect to run again if React re-runs it (StrictMode) before finishing
      if (!done) loadedKey.current = null
    }
  }, [authLoading, user, projectParam, templateParam, draftParam])

  const handleEbookChange = useCallback((next: EBook) => {
    dirty.current = true
    setSaveState('dirty')
    setPreviewStale(true)
    setEbook(next)
  }, [])

  const handlePositionsChange = useCallback((next: Positions) => {
    dirty.current = true
    setSaveState('dirty')
    setPreviewStale(true)
    setPositions(next)
  }, [])

  const confirmDeleteChapter = useCallback(
    (title: string) =>
      confirm({
        title: `Delete "${title}"?`,
        description: 'The chapter and its text are removed from this book.',
        confirmLabel: 'Delete chapter',
        destructive: true,
      }),
    [confirm]
  )

  // Persist the book: update the project when there is one, otherwise create it
  // (this is the moment template usage is logged), and keep a draft as a safety net.
  const persist = useCallback(async (): Promise<string | null> => {
    const { ebook: book, positions: pos, projectId: pid, resolved: tpl } = latest.current
    if (!user || !book) return null
    const fields = {
      title: book.title,
      author: book.author,
      subtitle: book.subtitle ?? '',
      chapters: book.chapters,
      elementPositions: cleanPositions(pos),
    }
    // Clear the flag before writing: edits made while the request is in flight mark it again
    const wasDirty = dirty.current
    dirty.current = false
    if (pid) {
      try {
        await updateUserProject(pid, fields)
      } catch (err) {
        dirty.current = dirty.current || wasDirty
        throw err
      }
      return pid
    }
    if (creating.current) {
      dirty.current = dirty.current || wasDirty
      return null
    }
    creating.current = true
    try {
      const templateId = tpl?.id ?? book.templateId ?? DEFAULT_TEMPLATE_ID
      const id = await createUserProject(user.uid, templateId, {
        ...fields,
        templateSource: tpl?.source ?? 'builtin',
        customizations: tpl?.style && tpl.source === 'user' ? { style: tpl.style } : {},
        status: 'draft',
      })
      latest.current.projectId = id
      void clearUserDraft(user.uid)
      setProjectId(id)
      loadedKey.current = `${id}||`
      window.history.replaceState(null, '', `/editor?project=${id}`)
      return id
    } catch (err) {
      dirty.current = dirty.current || wasDirty
      throw err
    } finally {
      creating.current = false
    }
  }, [user])

  // Auto-save: every 30 seconds while there are unsaved changes, and when the tab is
  // hidden. The first save creates the project; later saves update it. If the account
  // save fails the book is kept as a draft so nothing is lost.
  const autoSaving = useRef(false)
  const autoSave = useCallback(async () => {
    if (!user || !dirty.current || !latest.current.ebook || autoSaving.current) return
    autoSaving.current = true
    setSaveState('saving')
    try {
      const id = await persist()
      if (id) {
        setSaveState(dirty.current ? 'dirty' : 'saved')
        setSavedAt(Date.now())
      } else {
        setSaveState('dirty')
      }
    } catch (err) {
      console.error('Auto-save error:', err)
      await saveUserDraft(user.uid, latest.current.ebook)
      setSaveState('error')
    } finally {
      autoSaving.current = false
    }
  }, [user, persist])

  useEffect(() => {
    if (!user) return
    const interval = setInterval(() => void autoSave(), 30000)
    const onHide = () => {
      if (document.visibilityState === 'hidden') void autoSave()
    }
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [user, autoSave])

  const handleSaveAndCompile = useCallback(async () => {
    const { ebook: book, positions: pos, resolved: tpl } = latest.current
    if (!book) return

    setError('')
    setIsCompiling(true)

    try {
      try {
        setSaveState('saving')
        await persist()
        setSaveState(dirty.current ? 'dirty' : 'saved')
        setSavedAt(Date.now())
      } catch (err) {
        console.error('Project save error:', err)
        setSaveState('error')
        setError('Could not save to your account. Compiling anyway; try saving again later.')
      }

      const html = await compilePreview(bookPayload(book, tpl, pos))
      setPreviewHtml(html)
      setPreviewStale(false)
      setPane('preview')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setIsCompiling(false)
    }
  }, [persist])

  // PDF: the browser print dialog on the compiled preview ("Save as PDF"). The
  // preview HTML carries @page size and print CSS for a 6 x 9 in book.
  const handlePrint = useCallback(() => {
    const iframe = document.querySelector<HTMLIFrameElement>('#ebook-preview-frame')
    if (!iframe?.contentWindow) {
      setError('Compile the book first, then print or save it as PDF.')
      return
    }
    setPane('preview')
    iframe.contentWindow.focus()
    iframe.contentWindow.print()
  }, [])

  const handleExport = useCallback(async (format: ExportFormat) => {
    const { ebook: book, positions: pos, resolved: tpl } = latest.current
    if (!book) return
    setError('')
    setExporting(format)
    try {
      const name = await downloadExport(format, bookPayload(book, tpl, pos))
      toast.success(`Downloaded ${name}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed')
    } finally {
      setExporting(null)
    }
  }, [])

  if (authLoading || loadingBook) {
    return <EditorSkeleton />
  }

  if (!user) return null // redirecting in effect

  if (!ebook) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <EmptyState
          className="w-full max-w-lg"
          icon={<FileQuestion />}
          title={error || 'Nothing to edit'}
          description="The book may have been deleted, or it belongs to another account."
          actions={
            <Button asChild>
              <Link href="/dashboard">Back to dashboard</Link>
            </Button>
          }
        />
      </div>
    )
  }

  const savedTime = savedAt ? new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
  const tabClass = (active: boolean) =>
    `inline-flex h-11 flex-1 items-center justify-center border-b-2 px-3 text-sm font-medium transition-colors lg:flex-none ${
      active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
    }`
  const totalWords = ebook.chapters.reduce((n, c) => n + (c.content.trim() ? c.content.trim().split(/\s+/).length : 0), 0)
  const jumpTo = (id: string) => {
    setTab('content')
    setPane('edit')
    requestAnimationFrame(() => {
      const el = document.getElementById(`chapter-${id}`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      el?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
    })
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-background">
      {confirmDialog}
      <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-card px-2 sm:gap-3 sm:px-4">
        <Button asChild variant="ghost" size="icon" className="shrink-0">
          <Link href="/dashboard" aria-label="Back to dashboard" title="Back to dashboard">
            <ArrowLeft aria-hidden="true" className="!size-5" />
          </Link>
        </Button>
        <Link href="/" aria-label="eBook Generator home" className="hidden shrink-0 sm:inline-flex">
          <LogoMark />
        </Link>
        <div className="min-w-0 flex-1 sm:ml-1">
          <p className="truncate font-serif text-base font-semibold leading-tight text-foreground sm:text-lg">{ebook.title || 'Untitled'}</p>
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <span
              data-testid="autosave-indicator"
              aria-live="polite"
              className={`inline-flex min-w-0 items-center gap-1.5 ${saveState === 'error' ? 'text-destructive' : ''}`}
            >
              {saveState === 'saving' ? (
                <>
                  <Loader2 aria-hidden="true" className="h-3 w-3 shrink-0 animate-spin" />
                  <span className="truncate">Saving...</span>
                </>
              ) : saveState === 'error' ? (
                <>
                  <AlertCircle aria-hidden="true" className="h-3 w-3 shrink-0" />
                  <span className="truncate">Save failed. Kept as a draft; will retry.</span>
                </>
              ) : saveState === 'dirty' ? (
                <>
                  <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
                  <span className="truncate">Unsaved changes. Auto-saves within 30s.</span>
                </>
              ) : savedAt ? (
                <>
                  <Check aria-hidden="true" className="h-3 w-3 shrink-0 text-success" />
                  <span className="truncate">Saved at {savedTime}</span>
                </>
              ) : (
                <span className="truncate">{projectId ? 'All changes saved' : 'Auto-saves after your first edit'}</span>
              )}
            </span>
            <span aria-hidden="true" className="hidden md:inline">·</span>
            <span className="hidden truncate md:inline">{resolved ? `${resolved.name} template` : 'Custom style'}</span>
          </div>
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <ExportMenu onPrint={handlePrint} onExport={handleExport} exporting={exporting} hasPreview={!!previewHtml} />
          <CompileButton onSaveAndCompile={handleSaveAndCompile} isCompiling={isCompiling} />
        </div>
      </header>

      {notice && !error && (
        <div role="status" className="flex items-center justify-between gap-3 border-b border-primary/15 bg-primary-soft px-4 py-2 text-sm text-foreground">
          <span>{notice}</span>
          <Button variant="ghost" size="sm" onClick={() => setNotice('')} aria-label="Dismiss message">Dismiss</Button>
        </div>
      )}
      {error && (
        <div className="border-b border-destructive/25 bg-destructive-soft px-4 py-2.5">
          <p className="flex items-center gap-2 text-sm text-destructive" role="alert">
            <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" /> {error}
          </p>
        </div>
      )}

      {/* Phones and tablets: one tab row for writing, layout and preview */}
      <div className="flex shrink-0 border-b border-border bg-card lg:hidden" role="tablist" aria-label="Editor view">
        <button role="tab" aria-selected={pane === 'edit' && tab === 'content'} className={tabClass(pane === 'edit' && tab === 'content')} onClick={() => { setTab('content'); setPane('edit') }}>
          Content
        </button>
        <button role="tab" aria-selected={pane === 'edit' && tab === 'layout'} className={tabClass(pane === 'edit' && tab === 'layout')} onClick={() => { setTab('layout'); setPane('edit') }}>
          Layout
        </button>
        <button role="tab" aria-selected={pane === 'preview'} className={tabClass(pane === 'preview')} onClick={() => setPane('preview')}>
          Preview
        </button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Chapter outline (wide screens) */}
        <nav aria-label="Chapters" className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface-sunken xl:flex">
          <div className="border-b border-border px-4 py-3">
            <p className="text-sm font-semibold text-foreground">Outline</p>
            <p className="text-xs text-muted-foreground">
              {ebook.chapters.length} {ebook.chapters.length === 1 ? 'chapter' : 'chapters'} · {totalWords.toLocaleString()} words
            </p>
          </div>
          <ol className="flex-1 space-y-0.5 overflow-y-auto p-2">
            {ebook.chapters.map((c, i) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => jumpTo(c.id)}
                  className="flex min-h-10 w-full items-baseline gap-2 rounded-md px-2.5 py-2 text-left text-sm text-foreground hover:bg-accent"
                >
                  <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}.</span>
                  <span className="line-clamp-2">{c.title || 'Untitled chapter'}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className={`${pane === 'edit' ? 'flex' : 'hidden'} min-w-0 flex-1 flex-col overflow-hidden lg:flex lg:border-r lg:border-border`}>
          <div className="hidden shrink-0 gap-4 border-b border-border bg-card px-4 lg:flex" role="tablist" aria-label="Editor mode">
            <button role="tab" aria-selected={tab === 'content'} className={tabClass(tab === 'content')} onClick={() => setTab('content')}>
              Content
            </button>
            <button role="tab" aria-selected={tab === 'layout'} className={tabClass(tab === 'layout')} onClick={() => setTab('layout')}>
              Layout
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {tab === 'content' ? (
              <EditorPanel ebook={ebook} setEbook={handleEbookChange} confirmDelete={confirmDeleteChapter} />
            ) : (
              <div className="px-4 py-6 sm:px-8 sm:py-8">
                <LayoutEditor
                  positions={positions}
                  onChange={handlePositionsChange}
                  text={{ title: ebook.title, subtitle: ebook.subtitle, author: ebook.author }}
                />
              </div>
            )}
          </div>
        </div>
        <div className={`${pane === 'preview' ? 'block' : 'hidden'} w-full min-w-0 overflow-hidden lg:block lg:w-[46%] lg:shrink-0`}>
          <PreviewPanel previewHtml={previewHtml} isCompiling={isCompiling} stale={previewStale} />
        </div>
      </div>

      {/* Phones and tablets: actions at the bottom, within thumb reach */}
      <div className="flex shrink-0 items-center gap-2 border-t border-border bg-card px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] lg:hidden">
        <ExportMenu onPrint={handlePrint} onExport={handleExport} exporting={exporting} hasPreview={!!previewHtml} />
        <CompileButton onSaveAndCompile={handleSaveAndCompile} isCompiling={isCompiling} className="flex-1" />
      </div>
    </div>
  )
}

function EditorSkeleton() {
  return (
    <div role="status" aria-label="Loading editor" className="flex h-[100dvh] flex-col bg-background">
      <div className="flex h-16 items-center gap-3 border-b border-border bg-card px-4">
        <Skeleton className="h-10 w-10" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-3 w-32" />
        </div>
      </div>
      <div className="flex flex-1">
        <div className="mx-auto w-full max-w-3xl space-y-4 p-6 lg:w-1/2">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
        <div className="hidden w-[46%] bg-canvas lg:block" />
      </div>
    </div>
  )
}

export default function EditorPage() {
  return (
    <Suspense
      fallback={<EditorSkeleton />}
    >
      <EditorContent />
    </Suspense>
  )
}
