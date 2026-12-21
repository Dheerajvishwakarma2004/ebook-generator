'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'

interface PreviewPanelProps {
  previewHtml: string
  isCompiling: boolean
  /** true when the book changed after the last compile */
  stale?: boolean
}

const PAGE_WIDTH = 624

export default function PreviewPanel({ previewHtml, isCompiling, stale = false }: PreviewPanelProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [iframeHeight, setIframeHeight] = useState(900)
  // The book is laid out at 6.5 in (624 px); on narrower panes it is scaled down to fit
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const update = () => setScale(Math.min(1, (el.clientWidth - 16) / PAGE_WIDTH))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [previewHtml])

  const adjustHeight = useCallback(() => {
    const iframe = iframeRef.current
    if (!iframe?.contentDocument?.body) return
    const h = iframe.contentDocument.body.scrollHeight
    if (h > 0) setIframeHeight(h + 48)
  }, [])

  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe || !previewHtml) return

    const onLoad = () => {
      adjustHeight()
      // observe for late-loading fonts etc
      const timer = setTimeout(adjustHeight, 500)
      return () => clearTimeout(timer)
    }
    iframe.addEventListener('load', onLoad)
    return () => iframe.removeEventListener('load', onLoad)
  }, [previewHtml, adjustHeight])

  return (
    <div className="relative flex h-full flex-col bg-canvas">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-border bg-card px-4 sm:px-5">
        <h2 className="text-sm font-semibold text-foreground">Preview</h2>
        {previewHtml && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${stale ? 'bg-warning' : 'bg-success'}`} />
            {stale ? 'Changes not in the preview yet' : 'Up to date'}
          </span>
        )}
      </div>

      <div className="relative flex-1 overflow-hidden">
        {isCompiling && (
          <div role="status" className="absolute inset-0 z-10 flex items-center justify-center bg-canvas/70 backdrop-blur-sm">
            <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-5 py-4 shadow-lg">
              <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-primary" />
              <div>
                <p className="text-sm font-medium text-foreground">Typesetting your book...</p>
                <p className="text-xs text-muted-foreground">Cover, contents and chapters</p>
              </div>
            </div>
          </div>
        )}

        {previewHtml ? (
          <div ref={scrollRef} className="h-full overflow-y-auto overflow-x-hidden py-4 sm:py-6">
            <div className="mx-auto" style={{ width: PAGE_WIDTH * scale, height: iframeHeight * scale }}>
            <iframe
              ref={iframeRef}
              id="ebook-preview-frame"
              srcDoc={previewHtml}
              // No scripts run inside the book. Same origin lets the editor size the frame
              // and call print(); allow-modals lets the print dialog open.
              sandbox="allow-same-origin allow-modals"
              style={{ height: iframeHeight, width: PAGE_WIDTH, transform: `scale(${scale})`, transformOrigin: 'top left' }}
              className="block border-none"
              title="eBook Preview"
            />
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div aria-hidden="true" className="mb-5 flex h-36 w-24 flex-col justify-center gap-1.5 rounded-sm bg-card px-3 shadow-book">
              <span className="mx-auto h-1.5 w-12 rounded-full bg-border" />
              <span className="mx-auto h-1 w-8 rounded-full bg-border/70" />
              <span className="mt-4 h-1 w-full rounded-full bg-border/60" />
              <span className="h-1 w-full rounded-full bg-border/60" />
              <span className="h-1 w-2/3 rounded-full bg-border/60" />
            </div>
            <p className="font-serif text-lg font-semibold text-foreground">No preview yet</p>
            <p className="mt-1 max-w-xs text-sm text-muted-foreground">
              Press Save &amp; Compile to see your book typeset, page by page.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
