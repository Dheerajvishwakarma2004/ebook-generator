'use client'

import { Button } from '@/components/ui/button'
import type { ExportFormat } from '@/lib/ebook/client'

interface ActionBarProps {
  onSaveAndCompile: () => void
  onPrint: () => void
  onExport: (format: ExportFormat) => void
  isCompiling: boolean
  exporting: ExportFormat | null
  hasPreview: boolean
  status: 'idle' | 'saving' | 'compiling' | 'complete'
}

const DownloadIcon = () => (
  <svg className="mr-1.5 h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
  </svg>
)

export default function ActionBar({ onSaveAndCompile, onPrint, onExport, isCompiling, exporting, hasPreview, status }: ActionBarProps) {
  const getStatusIndicator = () => {
    switch (status) {
      case 'saving':
        return (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            <span>Saving...</span>
          </div>
        )
      case 'compiling':
        return (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            <span>Compiling...</span>
          </div>
        )
      case 'complete':
        return (
          <div className="flex items-center gap-2 text-xs text-accent">
            <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                clipRule="evenodd"
              />
            </svg>
            <span>Compilation complete</span>
          </div>
        )
      default:
        return null
    }
  }

  const exportClass = 'rounded-lg bg-transparent px-3 py-2 text-xs font-semibold uppercase tracking-wide'

  return (
    <div className="border-t border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-6">
        <div className="h-5 sm:min-w-36" aria-live="polite">{getStatusIndicator()}</div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Export">
          <Button onClick={() => onExport('epub')} aria-label="Download EPUB" variant="outline" disabled={!!exporting} className={exportClass}>
            <DownloadIcon />
            {exporting === 'epub' ? 'Preparing...' : 'EPUB'}
          </Button>
          <Button onClick={() => onExport('html')} aria-label="Download HTML" variant="outline" disabled={!!exporting} className={exportClass}>
            <DownloadIcon />
            {exporting === 'html' ? 'Preparing...' : 'HTML'}
          </Button>
          <Button
            onClick={onPrint}
            aria-label="Print or save as PDF"
            variant="outline"
            disabled={!hasPreview}
            title={hasPreview ? 'Opens the print dialog; choose "Save as PDF"' : 'Compile first to print or save as PDF'}
            className={exportClass}
          >
            <DownloadIcon />
            PDF (print)
          </Button>
          <Button
            onClick={onSaveAndCompile}
            disabled={isCompiling}
            className="rounded-lg bg-accent px-5 py-2 text-xs font-semibold uppercase tracking-wide text-accent-foreground transition-all hover:bg-accent/90 disabled:opacity-50"
          >
            {isCompiling ? 'Compiling...' : 'Save & Compile'}
          </Button>
        </div>
      </div>
    </div>
  )
}
