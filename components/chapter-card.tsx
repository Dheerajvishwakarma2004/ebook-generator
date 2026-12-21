'use client'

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
}

const iconButton =
  'rounded p-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-not-allowed disabled:opacity-30'

export default function ChapterCard({
  chapter,
  index,
  total,
  onTitleChange,
  onContentChange,
  onRemove,
  onMove,
  canRemove,
}: ChapterCardProps) {
  const position = index !== undefined ? index + 1 : undefined
  const label = position ? `chapter ${position}` : 'chapter'
  const words = chapter.content.trim() ? chapter.content.trim().split(/\s+/).length : 0

  return (
    <div className="group overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:border-accent/50" data-testid="chapter-card">
      <div className="mb-4 flex items-center justify-between gap-2">
        {position && <span className="text-xs font-semibold tabular-nums text-muted-foreground">{String(position).padStart(2, '0')}</span>}
        <input
          type="text"
          value={chapter.title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="Chapter title"
          aria-label={position ? `Chapter ${position} title` : 'Chapter title'}
          maxLength={200}
          className="min-w-0 flex-1 rounded bg-transparent text-base font-semibold text-foreground placeholder-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        />
        {onMove && total !== undefined && index !== undefined && (
          <>
            <button type="button" onClick={() => onMove(-1)} disabled={index === 0} className={iconButton} aria-label={`Move ${label} up`} title="Move up">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
              </svg>
            </button>
            <button type="button" onClick={() => onMove(1)} disabled={index === total - 1} className={iconButton} aria-label={`Move ${label} down`} title="Move down">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </>
        )}
        {canRemove && (
          <button type="button" onClick={onRemove} className={`${iconButton} hover:text-destructive`} title="Remove chapter" aria-label={`Remove ${label}`}>
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      <textarea
        value={chapter.content}
        onChange={(e) => onContentChange(e.target.value)}
        placeholder="Write your chapter content here..."
        aria-label={position ? `Chapter ${position} content` : 'Chapter content'}
        className="h-56 w-full resize-y rounded bg-transparent text-sm leading-relaxed text-foreground placeholder-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      />
      <p className="mt-2 text-[11px] text-muted-foreground">{words} {words === 1 ? 'word' : 'words'}</p>
    </div>
  )
}
