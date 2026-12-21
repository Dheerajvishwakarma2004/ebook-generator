'use client'

import { ChevronDown, Download, FileText, Loader2, Printer, Tablet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { ExportFormat } from '@/lib/ebook/client'
import { cn } from '@/lib/utils'

interface ExportMenuProps {
  onPrint: () => void
  onExport: (format: ExportFormat) => void
  exporting: ExportFormat | null
  hasPreview: boolean
  className?: string
}

/** Export dropdown: EPUB and HTML downloads, PDF through the print dialog. */
export function ExportMenu({ onPrint, onExport, exporting, hasPreview, className }: ExportMenuProps) {
  const item = 'flex min-h-12 cursor-pointer items-start gap-3 px-3 py-2.5'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className={className} disabled={!!exporting}>
          {exporting ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Download aria-hidden="true" />}
          {exporting ? 'Preparing...' : 'Export'}
          <ChevronDown aria-hidden="true" className="-mr-1 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1.5">
        <DropdownMenuLabel className="px-3 text-xs font-medium text-muted-foreground">Download your book</DropdownMenuLabel>
        <DropdownMenuItem aria-label="Download EPUB" className={item} onSelect={() => onExport('epub')}>
          <Tablet aria-hidden="true" className="mt-0.5 text-primary" />
          <span>
            <span className="block font-medium">EPUB</span>
            <span className="block text-xs text-muted-foreground">For Kindle, Apple Books and e-readers</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem aria-label="Download HTML" className={item} onSelect={() => onExport('html')}>
          <FileText aria-hidden="true" className="mt-0.5 text-primary" />
          <span>
            <span className="block font-medium">HTML</span>
            <span className="block text-xs text-muted-foreground">One file with styles, ready to host</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem aria-label="Print or save as PDF" className={item} disabled={!hasPreview} onSelect={onPrint}>
          <Printer aria-hidden="true" className="mt-0.5 text-primary" />
          <span>
            <span className="block font-medium">PDF (print)</span>
            <span className="block text-xs text-muted-foreground">
              {hasPreview ? 'Opens the print dialog; choose "Save as PDF"' : 'Save & Compile first to print or save as PDF'}
            </span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface CompileButtonProps {
  onSaveAndCompile: () => void
  isCompiling: boolean
  className?: string
}

export function CompileButton({ onSaveAndCompile, isCompiling, className }: CompileButtonProps) {
  return (
    <Button onClick={onSaveAndCompile} disabled={isCompiling} className={cn(className)}>
      {isCompiling && <Loader2 aria-hidden="true" className="animate-spin" />}
      {isCompiling ? 'Compiling...' : 'Save & Compile'}
    </Button>
  )
}
