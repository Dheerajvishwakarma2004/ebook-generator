'use client'

import { useRef, useState } from 'react'
import type { ElementPosition, PositionKey } from '@/lib/types'
import { cleanPositions, type Positions } from '@/lib/positions'

interface LayoutEditorProps {
  positions: Positions
  onChange: (positions: Positions) => void
  text: { title: string; subtitle?: string; author: string }
}

const COVER_KEYS = ['title', 'subtitle', 'author'] as const
type CoverKey = (typeof COVER_KEYS)[number]

const LABELS: Record<CoverKey, string> = { title: 'Title', subtitle: 'Subtitle', author: 'Author' }
// Where an element sits on the canvas until the user moves it (percent of page)
const DEFAULTS: Record<CoverKey, { x: number; y: number }> = {
  title: { x: 50, y: 40 },
  subtitle: { x: 50, y: 50 },
  author: { x: 50, y: 62 },
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export default function LayoutEditor({ positions, onChange, text }: LayoutEditorProps) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<CoverKey | null>(null)

  const current = (key: CoverKey) => ({
    x: positions[key]?.x ?? DEFAULTS[key].x,
    y: positions[key]?.y ?? DEFAULTS[key].y,
  })

  const update = (key: PositionKey, patch: Partial<ElementPosition>) => {
    onChange(cleanPositions({ ...positions, [key]: { ...positions[key], ...patch } }))
  }

  const move = (key: CoverKey, x: number, y: number) => {
    update(key, { x: Math.round(clamp(x, 0, 100)), y: Math.round(clamp(y, 0, 100)) })
  }

  const handlePointerDown = (key: CoverKey) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(key)
  }

  const handlePointerMove = (key: CoverKey) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging !== key || !canvasRef.current) return
    const rect = canvasRef.current.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    move(key, ((e.clientX - rect.left) / rect.width) * 100, ((e.clientY - rect.top) / rect.height) * 100)
  }

  const handleKeyDown = (key: CoverKey) => (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 5 : 1
    const { x, y } = current(key)
    if (e.key === 'ArrowLeft') move(key, x - step, y)
    else if (e.key === 'ArrowRight') move(key, x + step, y)
    else if (e.key === 'ArrowUp') move(key, x, y - step)
    else if (e.key === 'ArrowDown') move(key, x, y + step)
    else return
    e.preventDefault()
  }

  const chapter = positions['chapter-title'] ?? {}
  const inputClass = 'field-control mt-1 px-2.5 tabular-nums'

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-foreground">Layout</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        These settings apply to your copy only. Drag an element on the cover, use the arrow keys when it is
        focused (hold Shift for bigger steps), or type exact values.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <div
          ref={canvasRef}
          className="relative mx-auto w-[220px] touch-none select-none overflow-hidden rounded-sm bg-white shadow-book md:sticky md:top-4"
          style={{ aspectRatio: '2 / 3' }}
          aria-label="Cover layout canvas"
        >
          {COVER_KEYS.map((key) => {
            const p = positions[key]
            if (p?.hidden) return null
            const { x, y } = current(key)
            const value = key === 'title' ? text.title : key === 'subtitle' ? text.subtitle || 'Subtitle' : text.author
            return (
              <div
                key={key}
                role="slider"
                tabIndex={0}
                aria-label={`${LABELS[key]} position`}
                aria-valuetext={`${x} percent across, ${y} percent down`}
                aria-valuenow={x}
                aria-valuemin={0}
                aria-valuemax={100}
                onPointerDown={handlePointerDown(key)}
                onPointerMove={handlePointerMove(key)}
                onPointerUp={() => setDragging(null)}
                onPointerCancel={() => setDragging(null)}
                onKeyDown={handleKeyDown(key)}
                className={`absolute max-w-[80%] -translate-x-1/2 -translate-y-1/2 cursor-grab truncate rounded border px-2 py-1 text-center text-xs leading-tight text-[#1a1a1a] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  dragging === key ? 'cursor-grabbing border-primary bg-primary-soft' : 'border-dashed border-[#9aa0aa] bg-[#f7f7f5] hover:border-primary'
                }`}
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                {value || LABELS[key]}
              </div>
            )
          })}
        </div>

        <div className="space-y-3">
          {COVER_KEYS.map((key) => {
            const p = positions[key] ?? {}
            const { x, y } = current(key)
            return (
              <fieldset key={key} className="rounded-lg border border-border bg-card p-4 shadow-xs">
                <legend className="px-1 text-sm font-semibold text-foreground">
                  Cover {LABELS[key].toLowerCase()}
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs font-medium text-muted-foreground">
                    Across %
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={x}
                      onChange={(e) => move(key, Number(e.target.value), y)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-xs font-medium text-muted-foreground">
                    Down %
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={y}
                      onChange={(e) => move(key, x, Number(e.target.value))}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-xs font-medium text-muted-foreground">
                    Size pt
                    <input
                      type="number"
                      min={6}
                      max={96}
                      value={p.fontSize ?? ''}
                      placeholder="auto"
                      onChange={(e) =>
                        update(key, { fontSize: e.target.value === '' ? undefined : clamp(Number(e.target.value), 6, 96) })
                      }
                      className={inputClass}
                    />
                  </label>
                </div>
                <label className="mt-3 flex min-h-11 items-center gap-2.5 text-sm text-foreground sm:min-h-9">
                  <input
                    className="h-4 w-4 accent-[hsl(var(--primary))]"
                    type="checkbox"
                    checked={!!p.hidden}
                    onChange={(e) => update(key, { hidden: e.target.checked })}
                  />
                  Hide on cover
                </label>
              </fieldset>
            )
          })}

          <fieldset className="rounded-lg border border-border bg-card p-4 shadow-xs">
            <legend className="px-1 text-sm font-semibold text-foreground">
              Chapter headings
            </legend>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs font-medium text-muted-foreground">
                Alignment
                <select
                  value={chapter.align ?? ''}
                  onChange={(e) => update('chapter-title', { align: (e.target.value || undefined) as ElementPosition['align'] })}
                  className={inputClass}
                >
                  <option value="">Template</option>
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </label>
              <label className="text-xs font-medium text-muted-foreground">
                Offset down %
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={chapter.y ?? ''}
                  placeholder="0"
                  onChange={(e) =>
                    update('chapter-title', { y: e.target.value === '' ? undefined : clamp(Number(e.target.value), 0, 100) })
                  }
                  className={inputClass}
                />
              </label>
              <label className="text-xs font-medium text-muted-foreground">
                Size pt
                <input
                  type="number"
                  min={6}
                  max={96}
                  value={chapter.fontSize ?? ''}
                  placeholder="auto"
                  onChange={(e) =>
                    update('chapter-title', { fontSize: e.target.value === '' ? undefined : clamp(Number(e.target.value), 6, 96) })
                  }
                  className={inputClass}
                />
              </label>
            </div>
          </fieldset>

          <button
            type="button"
            onClick={() => onChange({})}
            className="link-quiet underline-offset-2 hover:underline"
          >
            Reset layout to template defaults
          </button>
        </div>
      </div>
    </div>
  )
}
