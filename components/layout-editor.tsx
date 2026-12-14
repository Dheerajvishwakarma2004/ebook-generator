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
  const inputClass =
    'w-full rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20'

  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">
        These settings apply to your copy only. Drag an element on the cover, use the arrow keys when it is
        focused (hold Shift for bigger steps), or type exact values.
      </p>

      <div className="grid gap-6 sm:grid-cols-[180px_1fr]">
        <div
          ref={canvasRef}
          className="relative mx-auto w-[180px] touch-none select-none overflow-hidden rounded border border-border bg-white shadow-inner"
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
                className={`absolute max-w-[80%] -translate-x-1/2 -translate-y-1/2 cursor-grab truncate rounded border px-1.5 py-0.5 text-center text-[10px] leading-tight text-black focus:outline-none focus:ring-2 focus:ring-accent ${
                  dragging === key ? 'cursor-grabbing border-accent bg-accent/20' : 'border-dashed border-gray-400 bg-gray-50'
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
              <fieldset key={key} className="rounded-lg border border-border p-3">
                <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Cover {LABELS[key].toLowerCase()}
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs text-muted-foreground">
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
                  <label className="text-xs text-muted-foreground">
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
                  <label className="text-xs text-muted-foreground">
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
                <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={!!p.hidden}
                    onChange={(e) => update(key, { hidden: e.target.checked })}
                  />
                  Hide on cover
                </label>
              </fieldset>
            )
          })}

          <fieldset className="rounded-lg border border-border p-3">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Chapter headings
            </legend>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs text-muted-foreground">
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
              <label className="text-xs text-muted-foreground">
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
              <label className="text-xs text-muted-foreground">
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
            className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Reset layout to template defaults
          </button>
        </div>
      </div>
    </div>
  )
}
