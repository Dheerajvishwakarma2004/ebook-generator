'use client'

import type { EBook } from '@/lib/templates'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import ChapterCard from './chapter-card'

interface EditorPanelProps {
  ebook: EBook
  setEbook: (ebook: EBook) => void
  /** Asks before a chapter with text is deleted; resolves true to delete. */
  confirmDelete?: (chapterTitle: string) => Promise<boolean>
}

export default function EditorPanel({ ebook, setEbook, confirmDelete }: EditorPanelProps) {
  const handleTitleChange = (value: string) => {
    setEbook({ ...ebook, title: value })
  }

  const handleAuthorChange = (value: string) => {
    setEbook({ ...ebook, author: value })
  }

  const handleSubtitleChange = (value: string) => {
    setEbook({ ...ebook, subtitle: value })
  }

  const handleChapterTitleChange = (id: string, title: string) => {
    setEbook({
      ...ebook,
      chapters: ebook.chapters.map((ch) => (ch.id === id ? { ...ch, title } : ch)),
    })
  }

  const handleChapterContentChange = (id: string, content: string) => {
    setEbook({
      ...ebook,
      chapters: ebook.chapters.map((ch) => (ch.id === id ? { ...ch, content } : ch)),
    })
  }

  const handleAddChapter = () => {
    const newChapterId = Date.now().toString()
    setEbook({
      ...ebook,
      chapters: [
        ...ebook.chapters,
        {
          id: ebook.chapters.some((c) => c.id === newChapterId) ? `${newChapterId}-${ebook.chapters.length}` : newChapterId,
          title: `Chapter ${ebook.chapters.length + 1}`,
          content: '',
        },
      ],
    })
  }

  const handleRemoveChapter = async (id: string) => {
    if (ebook.chapters.length === 1) {
      return
    }
    const chapter = ebook.chapters.find((ch) => ch.id === id)
    if (chapter?.content.trim()) {
      const ok = confirmDelete
        ? await confirmDelete(chapter.title || 'this chapter')
        : window.confirm(`Delete "${chapter.title || 'this chapter'}" and its text?`)
      if (!ok) return
    }
    setEbook({
      ...ebook,
      chapters: ebook.chapters.filter((ch) => ch.id !== id),
    })
  }

  const handleMoveChapter = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= ebook.chapters.length) return
    const chapters = [...ebook.chapters]
    ;[chapters[index], chapters[target]] = [chapters[target], chapters[index]]
    setEbook({ ...ebook, chapters })
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 sm:px-8 sm:py-8">
      <section aria-labelledby="book-details-heading" className="rounded-lg border border-border bg-card p-4 shadow-xs sm:p-5">
        <h2 id="book-details-heading" className="text-sm font-semibold text-foreground">Book details</h2>
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="editor-1" className="field-label">Book Title</label>
            <input
              id="editor-1"
              type="text"
              value={ebook.title}
              onChange={(e) => handleTitleChange(e.target.value)}
              maxLength={200}
              placeholder="Enter book title"
              className="field-control font-serif text-lg sm:text-lg"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="editor-2" className="field-label">Author Name</label>
              <input id="editor-2" type="text" value={ebook.author} onChange={(e) => handleAuthorChange(e.target.value)} maxLength={200} placeholder="Enter author name" className="field-control" />
            </div>
            <div>
              <label htmlFor="editor-3" className="field-label">
                Subtitle <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <input id="editor-3" type="text" value={ebook.subtitle || ''} onChange={(e) => handleSubtitleChange(e.target.value)} maxLength={300} placeholder="Enter subtitle" className="field-control" />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="chapters-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="chapters-heading" className="font-serif text-2xl font-semibold text-foreground">Chapters</h2>
            <p className="text-sm text-muted-foreground">
              {ebook.chapters.length} {ebook.chapters.length === 1 ? 'chapter' : 'chapters'}
            </p>
          </div>
          <details className="group w-full text-sm">
            <summary className="-ml-2 inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 font-medium text-primary hover:bg-primary-soft sm:min-h-9">
              Formatting tips
            </summary>
            <div id="formatting-help" className="mt-2 rounded-md border border-border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
              A blank line starts a new paragraph. Start a line with <code className="rounded bg-muted px-1">- </code> for a bullet,{' '}
              <code className="rounded bg-muted px-1">1. </code> for a numbered item, <code className="rounded bg-muted px-1">## </code> for a
              section heading. Use <code className="rounded bg-muted px-1">**bold**</code> and <code className="rounded bg-muted px-1">*italic*</code>.
            </div>
          </details>
        </div>

        <div className="mt-4 space-y-4">
          {ebook.chapters.map((chapter, index) => (
            <ChapterCard
              key={chapter.id}
              chapter={chapter}
              index={index}
              total={ebook.chapters.length}
              onMove={(direction) => handleMoveChapter(index, direction)}
              onTitleChange={(title) => handleChapterTitleChange(chapter.id, title)}
              onContentChange={(content) => handleChapterContentChange(chapter.id, content)}
              onRemove={() => handleRemoveChapter(chapter.id)}
              canRemove={ebook.chapters.length > 1}
              describedBy="formatting-help"
            />
          ))}
        </div>

        <Button
          onClick={handleAddChapter}
          disabled={ebook.chapters.length >= 200}
          variant="outline"
          className="mt-4 h-12 w-full border-dashed bg-transparent text-muted-foreground hover:text-foreground"
        >
          <Plus aria-hidden="true" /> Add chapter
        </Button>
      </section>
    </div>
  )
}
