'use client'
// Browser helpers for the book routes: payload building and file downloads.
import type { EBook } from '@/lib/templates'
import type { ResolvedTemplate } from '@/lib/template-source'
import { mergePositions, type Positions } from '@/lib/positions'

export type ExportFormat = 'epub' | 'html'

/** Body for /api/compile-ebook and /api/export. */
export function bookPayload(book: EBook, tpl: ResolvedTemplate | null, positions: Positions) {
  const merged = mergePositions(tpl?.positions, positions)
  return {
    title: book.title,
    author: book.author,
    subtitle: book.subtitle ?? '',
    chapters: book.chapters,
    templateId: tpl?.id ?? book.templateId,
    style: tpl?.style,
    positions: Object.keys(merged).length ? merged : undefined,
  }
}

async function errorMessage(res: Response, fallback: string) {
  const body = (await res.json().catch(() => null)) as { error?: string } | null
  return body?.error || fallback
}

/** Requests a file from /api/export and saves it through a temporary link. */
export async function downloadExport(format: ExportFormat, payload: ReturnType<typeof bookPayload>): Promise<string> {
  const res = await fetch('/api/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, format }),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Export failed'))
  const disposition = res.headers.get('content-disposition') ?? ''
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `ebook.${format}`
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return name
}

export async function compilePreview(payload: ReturnType<typeof bookPayload>): Promise<string> {
  const res = await fetch('/api/compile-ebook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Compilation failed'))
  const data = (await res.json()) as { html: string }
  return data.html
}
