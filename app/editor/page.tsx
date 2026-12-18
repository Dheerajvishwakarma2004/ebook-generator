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
import { resolveTemplate, type ResolvedTemplate } from '@/lib/template-source'
import { cleanPositions, mergePositions, type Positions } from '@/lib/positions'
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
  const { firebaseUser, loading: authLoading } = useAuth()

  const [ebook, setEbook] = useState<EBook | null>(null)
  const [positions, setPositions] = useState<Positions>({})
  const [resolved, setResolved] = useState<ResolvedTemplate | null>(null)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [previewHtml, setPreviewHtml] = useState('')
  const [isCompiling, setIsCompiling] = useState(false)
  const [status, setStatus] = useState<'idle' | 'saving' | 'compiling' | 'complete'>('idle')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isSavingDraft, setIsSavingDraft] = useState(false)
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
    if (!authLoading && !firebaseUser) {
      router.replace(`/login?redirect=${encodeURIComponent(returnUrl)}`)
    }
  }, [firebaseUser, authLoading, router, returnUrl])

  // Load a project, a draft or a template. Runs once per distinct set of URL params.
  useEffect(() => {
    if (authLoading || !firebaseUser) return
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
          if (!project || project.userId !== firebaseUser.uid) {
            setError('Project not found')
            return
          }
          const tpl = await resolveTemplate(project.templateId)
          if (cancelled) return
          const savedStyle = (project.customizations as { style?: ResolvedTemplate['style'] } | undefined)?.style
          setResolved(
            tpl
              ? { ...tpl, style: tpl.style ?? savedStyle }
              : savedStyle
                ? ({ id: project.templateId, name: 'Saved style', source: 'user', template: null, style: savedStyle, positions: {} })
                : null
          )
          setEbook({
            title: project.title,
            author: project.author,
            subtitle: project.subtitle,
            chapters: project.chapters,
            templateId: project.templateId,
          })
          setPositions(cleanPositions(project.elementPositions as Positions))
          setProjectId(project.id)
          return
        }

        if (draftParam) {
          const draft = await getUserDraft(firebaseUser.uid)
          if (draft) {
            const tpl = draft.templateId ? await resolveTemplate(draft.templateId) : null
            if (cancelled) return
            setResolved(tpl)
            setEbook(draft)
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
  }, [authLoading, firebaseUser, projectParam, templateParam, draftParam])

  const handleEbookChange = useCallback((next: EBook) => {
    dirty.current = true
    setEbook(next)
  }, [])

  const handlePositionsChange = useCallback((next: Positions) => {
    dirty.current = true
    setPositions(next)
  }, [])

  // Persist the book: update the project when there is one, otherwise create it
  // (this is the moment template usage is logged), and keep a draft as a safety net.
  const persist = useCallback(async (): Promise<string | null> => {
    const { ebook: book, positions: pos, projectId: pid, resolved: tpl } = latest.current
    if (!firebaseUser || !book) return null
    const fields = {
      title: book.title,
      author: book.author,
      subtitle: book.subtitle ?? '',
      chapters: book.chapters,
      elementPositions: cleanPositions(pos),
    }
    if (pid) {
      await updateUserProject(pid, fields)
      dirty.current = false
      return pid
    }
    if (creating.current) return null
    creating.current = true
    try {
      const templateId = tpl?.id ?? book.templateId ?? DEFAULT_TEMPLATE_ID
      const id = await createUserProject(firebaseUser.uid, templateId, {
        ...fields,
        templateSource: tpl?.source ?? 'builtin',
        customizations: tpl?.style && tpl.source === 'user' ? { style: tpl.style } : {},
        status: 'draft',
      })
      latest.current.projectId = id
      void clearUserDraft(firebaseUser.uid)
      setProjectId(id)
      loadedKey.current = `${id}||`
      window.history.replaceState(null, '', `/editor?project=${id}`)
      dirty.current = false
      return id
    } finally {
      creating.current = false
    }
  }, [firebaseUser])

  // Auto-save every 30 seconds while there are unsaved changes
  useEffect(() => {
    if (!firebaseUser) return
    const interval = setInterval(async () => {
      if (!dirty.current || !latest.current.ebook) return
      setIsSavingDraft(true)
      try {
        if (latest.current.projectId) await persist()
        else await saveUserDraft(firebaseUser.uid, latest.current.ebook)
        dirty.current = latest.current.projectId ? false : dirty.current
      } catch (err) {
        console.error('Auto-save error:', err)
      } finally {
        setIsSavingDraft(false)
      }
    }, 30000)
    return () => clearInterval(interval)
  }, [firebaseUser, persist])

  const handleSaveAndCompile = useCallback(async () => {
    const { ebook: book, positions: pos, resolved: tpl } = latest.current
    if (!book) return

    setError('')
    setStatus('saving')
    setIsCompiling(true)

    try {
      try {
        await persist()
      } catch (err) {
        console.error('Project save error:', err)
        setError('Could not save to your account. Compiling anyway; try saving again later.')
      }

      setStatus('compiling')
      const merged = mergePositions(tpl?.positions, pos)
      const response = await fetch('/api/compile-ebook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...book,
          templateId: tpl?.id ?? book.templateId,
          style: tpl?.style,
          positions: Object.keys(merged).length ? merged : undefined,
        }),
      })

      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.error || 'Compilation failed')
      }

      const data = await response.json()
      setPreviewHtml(data.html)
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

  const handleDownloadPdf = useCallback(() => {
    const iframe = document.querySelector<HTMLIFrameElement>('#ebook-preview-frame')
    if (!iframe?.contentWindow) return
    iframe.contentWindow.print()
  }, [])

  if (authLoading || loadingBook) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
      </div>
    )
  }

  if (!firebaseUser) return null // redirecting in effect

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
              {projectId ? ' | saved to your account' : ' | not saved yet'}
            </p>
          </div>
        </div>

        <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
          {isSavingDraft ? (
            <>
              <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              <span>Saving...</span>
            </>
          ) : (
            <span>{projectId ? 'Click Save & Compile to store changes' : 'Click Save & Compile to create the project'}</span>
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
        onDownloadPdf={handleDownloadPdf}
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
