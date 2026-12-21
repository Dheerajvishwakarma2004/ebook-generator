'use client'

import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface ChapterCardProps {
  chapter: {
    id: string
    title: string
    content: string
  }
  index?: number
  total?: number
  onTitleChange: (title: string) => void
  onContentChange: (content: string) => void
  onRemove: () => void
  onMove?: (direction: -1 | 1) => void
  canRemove: boolean
  /** id of formatting help text for the textarea */
  describedBy?: string
}

export default function ChapterCard({
  chapter,
  index,
  total,
  onTitleChange,
  onContentChange,
  onRemove,
  onMove,
  canRemove,
  describedBy,
}: ChapterCardProps) {
  const position = index !== undefined ? index + 1 : undefined
  const label = position ? `chapter ${position}` : 'chapter'
  const words = chapter.content.trim() ? chapter.content.trim().split(/\s+/).length : 0

  return (
    <section
      id={`chapter-${chapter.id}`}
      aria-label={position ? `Chapter ${position}` : 'Chapter'}
      className="group scroll-mt-4 rounded-lg border border-border bg-card shadow-xs transition-[border-color,box-shadow] focus-within:border-ring/50 focus-within:shadow-md"
      data-testid="chapter-card"
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 sm:px-4">
        {position && (
          <span aria-hidden="true" className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md bg-surface-sunken px-1.5 text-xs font-semibold tabular-nums text-muted-foreground">
            {String(position).padStart(2, '0')}
          </span>
        )}
        <input
          type="text"
          value={chapter.title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="Chapter title"
          aria-label={position ? `Chapter ${position} title` : 'Chapter title'}
          maxLength={200}
          className="min-h-11 min-w-0 flex-1 rounded-md bg-transparent px-2 font-serif text-lg font-semibold text-foreground placeholder:text-muted-foreground focus-visible:bg-surface-sunken/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        />
        {onMove && total !== undefined && index !== undefined && (
          <>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move ${label} up`} title="Move up">
              <ChevronUp aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => onMove(1)} disabled={index === total - 1} aria-label={`Move ${label} down`} title="Move down">
              <ChevronDown aria-hidden="true" />
            </Button>
          </>
        )}
        {canRemove && (
          <Button type="button" variant="ghost-danger" size="icon-sm" onClick={onRemove} title="Remove chapter" aria-label={`Remove ${label}`}>
            <X aria-hidden="true" />
          </Button>
        )}
      </div>

      <textarea
        value={chapter.content}
        onChange={(e) => onContentChange(e.target.value)}
        placeholder="Write your chapter content here..."
        aria-label={position ? `Chapter ${position} content` : 'Chapter content'}
        aria-describedby={describedBy}
        className="block min-h-[14rem] w-full resize-y bg-transparent px-4 py-4 font-serif text-[1.0625rem] leading-8 text-foreground placeholder:text-muted-foreground focus-visible:outline-none sm:px-5"
      />
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground sm:px-5">
        {words.toLocaleString()} {words === 1 ? 'word' : 'words'}
      </p>
    </section>
  )
}
