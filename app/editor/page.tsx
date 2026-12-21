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
import ActionBar from '@/components/action-bar'
import LayoutEditor from '@/components/layout-editor'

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
  const [status, setStatus] = useState<'idle' | 'saving' | 'compiling' | 'complete'>('idle')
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
    if (!authLoading && !user) {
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
    setEbook(next)
  }, [])

  const handlePositionsChange = useCallback((next: Positions) => {
    dirty.current = true
    setSaveState('dirty')
    setPositions(next)
  }, [])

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
    setStatus('saving')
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

      setStatus('compiling')
      const html = await compilePreview(bookPayload(book, tpl, pos))
      setPreviewHtml(html)
      setPane('preview')
      setStatus('complete')
      setTimeout(() => setStatus('idle'), 2500)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
      setStatus('idle')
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
      setNotice(`Downloaded ${name}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed')
    } finally {
      setExporting(null)
    }
  }, [])

  if (authLoading || loadingBook) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
      </div>
    )
  }

  if (!user) return null // redirecting in effect

  if (!ebook) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
        <p className="text-sm text-destructive">{error || 'Nothing to edit'}</p>
        <Link href="/dashboard" className="text-sm font-medium text-accent hover:underline">
          Back to dashboard
        </Link>
      </div>
    )
  }

  const tabClass = (active: boolean) =>
    `px-4 py-2 text-xs font-semibold uppercase tracking-wide border-b-2 transition-colors ${
      active ? 'border-accent text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
    }`

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2 sm:px-6 sm:py-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Dashboard
          </Link>
          <Link href="/library" className="text-xs font-medium text-muted-foreground hover:text-foreground">
            Library
          </Link>
          <div className="hidden h-5 w-px bg-border sm:block" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{ebook.title || 'Untitled'}</p>
            <p className="truncate text-[10px] text-muted-foreground">
              {resolved ? `${resolved.name} template` : 'Custom style'}
              {projectId ? ' | in your account' : ' | not saved yet'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted-foreground sm:text-xs" data-testid="autosave-indicator" aria-live="polite">
          {saveState === 'saving' ? (
            <>
              <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              <span>Saving...</span>
            </>
          ) : saveState === 'error' ? (
            <span className="text-destructive">Save failed. Kept as a draft; will retry.</span>
          ) : saveState === 'dirty' ? (
            <span>Unsaved changes. Auto-saves within 30s.</span>
          ) : savedAt ? (
            <span>Saved at {new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          ) : (
            <span>{projectId ? 'All changes saved' : 'Auto-saves after your first edit'}</span>
          )}
        </div>
      </header>

      {notice && !error && (
        <div className="border-b border-border bg-accent/10 px-6 py-2 text-xs text-foreground">{notice}</div>
      )}
      {error && (
        <div className="border-b border-destructive/30 bg-destructive/10 px-6 py-3">
          <p className="text-xs text-destructive" role="alert">{error}</p>
        </div>
      )}

      <div className="flex border-b border-border bg-card lg:hidden" role="tablist" aria-label="Editor view">
        {(['edit', 'preview'] as const).map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={pane === p}
            className={`${tabClass(pane === p)} flex-1`}
            onClick={() => setPane(p)}
          >
            {p === 'edit' ? 'Edit' : 'Preview'}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className={`${pane === 'edit' ? 'flex' : 'hidden'} w-full flex-col overflow-hidden border-border bg-background lg:flex lg:w-1/2 lg:border-r`}>
          <div className="flex border-b border-border bg-card px-4" role="tablist">
            <button role="tab" aria-selected={tab === 'content'} className={tabClass(tab === 'content')} onClick={() => setTab('content')}>
              Content
            </button>
            <button role="tab" aria-selected={tab === 'layout'} className={tabClass(tab === 'layout')} onClick={() => setTab('layout')}>
              Layout
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {tab === 'content' ? (
              <EditorPanel ebook={ebook} setEbook={handleEbookChange} />
            ) : (
              <div className="p-4 sm:p-8">
                <LayoutEditor
                  positions={positions}
                  onChange={handlePositionsChange}
                  text={{ title: ebook.title, subtitle: ebook.subtitle, author: ebook.author }}
                />
              </div>
            )}
          </div>
        </div>
        <div className={`${pane === 'preview' ? 'block' : 'hidden'} w-full overflow-hidden lg:block lg:w-1/2`}>
          <PreviewPanel previewHtml={previewHtml} isCompiling={isCompiling} />
        </div>
      </div>

      <ActionBar
        onSaveAndCompile={handleSaveAndCompile}
        onPrint={handlePrint}
        onExport={handleExport}
        exporting={exporting}
        isCompiling={isCompiling}
        hasPreview={!!previewHtml}
        status={status}
      />
    </div>
  )
}

export default function EditorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-background">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
        </div>
      }
    >
      <EditorContent />
    </Suspense>
  )
}
