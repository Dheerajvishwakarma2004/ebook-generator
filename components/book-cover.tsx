import type { CSSProperties } from 'react'
import { isValidColor } from '@/lib/compile-validate'
import { uiFontFamily } from '@/lib/cover-fonts'
import { cn } from '@/lib/utils'

export interface CoverSource {
  coverStyle?: string
  accentColor?: string
  fonts?: { heading?: string; body?: string }
  defaultContent?: { title?: string; subtitle?: string; author?: string }
}

interface BookCoverProps {
  template: CoverSource
  title?: string
  subtitle?: string
  author?: string
  className?: string
  /** Decorative by default (the surrounding card names the template). */
  label?: string
}

/**
 * A front cover drawn with HTML and CSS in the template's own fonts, accent and cover
 * style, mirroring the compiled cover in lib/ebook/html.ts. Text scales with the cover width
 * (container query units), so the same component works as a thumbnail and as a hero.
 */
export default function BookCover({ template, title, subtitle, author, className, label }: BookCoverProps) {
  const style = template.coverStyle ?? 'classic'
  const accent = isValidColor(template.accentColor) ? template.accentColor : '#23367F'
  const heading = uiFontFamily(template.fonts?.heading)
  const body = uiFontFamily(template.fonts?.body)
  const t = title ?? template.defaultContent?.title ?? 'Untitled'
  const s = subtitle ?? template.defaultContent?.subtitle ?? ''
  const a = author ?? template.defaultContent?.author ?? ''

  const root: CSSProperties = { containerType: 'inline-size', ['--cover-accent' as string]: accent, fontFamily: body }
  const h: CSSProperties = { fontFamily: heading }

  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('relative aspect-[2/3] w-full select-none overflow-hidden rounded-[3px] rounded-r-md bg-[#FDFBF6] text-[#1A1A1A] shadow-book', className)}
      style={root}
    >
      {style === 'bold' && <BoldCover t={t} s={s} a={a} h={h} />}
      {style === 'modern' && <ModernCover t={t} s={s} a={a} h={h} />}
      {style === 'elegant' && <ElegantCover t={t} s={s} a={a} h={h} />}
      {style === 'technical' && <TechnicalCover t={t} s={s} a={a} h={h} />}
      {style === 'creative' && <CreativeCover t={t} s={s} a={a} h={h} />}
      {!['bold', 'modern', 'elegant', 'technical', 'creative'].includes(style) && <ClassicCover t={t} s={s} a={a} h={h} />}
      {/* Spine highlight and page edge for a printed-book feel */}
      <span className="pointer-events-none absolute inset-y-0 left-0 w-[4%] bg-gradient-to-r from-black/20 via-black/5 to-transparent" />
      <span className="pointer-events-none absolute inset-y-0 left-[4%] w-px bg-white/30" />
    </div>
  )
}

type Part = { t: string; s: string; a: string; h: CSSProperties }

const titleSize = (t: string, base: number) => `${Math.max(base * 0.62, base - Math.max(0, t.length - 14) * 0.18)}cqw`

function ClassicCover({ t, s, a, h }: Part) {
  return (
    <div className="absolute inset-[6%] flex flex-col items-center justify-center border px-[8%] text-center" style={{ borderColor: 'color-mix(in srgb, var(--cover-accent) 45%, transparent)' }}>
      <span className="mb-[9%] block tracking-[0.5em]" style={{ color: 'var(--cover-accent)', fontSize: '5cqw' }}>&mdash;&mdash;&mdash;</span>
      <p className="font-bold leading-[1.15]" style={{ ...h, fontSize: titleSize(t, 11) }}>{t}</p>
      {s && <p className="mt-[5%] italic text-[#555]" style={{ fontSize: '4.6cqw' }}>{s}</p>}
      <p className="absolute bottom-[8%] font-semibold uppercase tracking-[0.18em] text-[#333]" style={{ fontSize: '3.8cqw' }}>{a}</p>
    </div>
  )
}

function ModernCover({ t, s, a, h }: Part) {
  return (
    <div className="absolute inset-0 flex flex-col justify-end bg-white p-[11%] pb-[14%] text-left">
      <span className="absolute left-[11%] top-[11%] font-semibold uppercase tracking-[0.2em] text-[#888]" style={{ fontSize: '3.4cqw' }}>{a}</span>
      <span className="mb-[7%] block h-[1.6%] w-[18%] rounded-full" style={{ background: 'var(--cover-accent)' }} />
      <p className="font-bold leading-[1.05] tracking-[-0.02em]" style={{ ...h, fontSize: titleSize(t, 13) }}>{t}</p>
      {s && <p className="mt-[5%] text-[#555]" style={{ fontSize: '4.6cqw' }}>{s}</p>}
    </div>
  )
}

function BoldCover({ t, s, a, h }: Part) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[10%] text-center text-white" style={{ background: 'var(--cover-accent)' }}>
      <span className="absolute inset-0 bg-gradient-to-br from-white/10 via-transparent to-black/25" />
      <p className="relative font-extrabold uppercase leading-[1.02] tracking-[-0.01em]" style={{ ...h, fontSize: titleSize(t, 13) }}>{t}</p>
      {s && <p className="relative mt-[5%] text-white/80" style={{ fontSize: '4.6cqw' }}>{s}</p>}
      <span className="relative my-[7%] block h-px w-[22%] bg-white/50" />
      <p className="relative font-semibold tracking-[0.08em] text-white/90" style={{ fontSize: '4cqw' }}>{a}</p>
    </div>
  )
}

function ElegantCover({ t, s, a, h }: Part) {
  const border = { borderColor: 'var(--cover-accent)' }
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[#FBF7EF] p-[9%]">
      <div className="flex h-full w-full flex-col items-center justify-center border-2 p-[3%]" style={border}>
        <div className="flex h-full w-full flex-col items-center justify-center border px-[8%] text-center" style={border}>
          <p className="font-bold leading-[1.15]" style={{ ...h, fontSize: titleSize(t, 11) }}>{t}</p>
          {s && <p className="mt-[6%] italic text-[#555]" style={{ fontSize: '4.4cqw' }}>{s}</p>}
          <p className="mt-[10%] uppercase tracking-[0.2em] text-[#444]" style={{ fontSize: '3.6cqw' }}>{a}</p>
        </div>
      </div>
    </div>
  )
}

function TechnicalCover({ t, s, a, h }: Part) {
  return (
    <div
      className="absolute inset-0 flex flex-col bg-white p-[11%] pt-[22%] text-left"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgb(0 0 0 / .045) 1px, transparent 1px), linear-gradient(to bottom, rgb(0 0 0 / .045) 1px, transparent 1px)',
        backgroundSize: '8cqw 8cqw',
      }}
    >
      <span className="mb-[7%] self-start border px-[2.5%] py-[1%] font-bold uppercase tracking-[0.18em]" style={{ color: 'var(--cover-accent)', borderColor: 'var(--cover-accent)', fontSize: '3cqw' }}>
        Technical reference
      </span>
      <p className="font-bold leading-[1.1]" style={{ ...h, fontSize: titleSize(t, 11) }}>{t}</p>
      {s && <p className="mt-[5%] text-[#555]" style={{ fontSize: '4.4cqw' }}>{s}</p>}
      <p className="mt-auto font-semibold text-[#333]" style={{ fontSize: '4cqw' }}>{a}</p>
      <span className="font-mono text-[#999]" style={{ fontSize: '3.2cqw' }}>v1.0</span>
    </div>
  )
}

function CreativeCover({ t, s, a, h }: Part) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden bg-[#FFFCF7] px-[10%] text-center">
      <span className="absolute -right-[25%] -top-[18%] h-[62%] w-[85%] rounded-full opacity-25" style={{ background: 'var(--cover-accent)' }} />
      <span className="absolute -bottom-[20%] -left-[30%] h-[45%] w-[75%] rounded-full opacity-[0.12]" style={{ background: 'var(--cover-accent)' }} />
      <p className="relative font-bold leading-[1.12]" style={{ ...h, fontSize: titleSize(t, 12) }}>{t}</p>
      {s && <p className="relative mt-[5%] italic text-[#555]" style={{ fontSize: '4.6cqw' }}>{s}</p>}
      <span className="relative my-[7%] block h-[1%] w-[28%] rounded-full" style={{ background: 'linear-gradient(90deg, var(--cover-accent), transparent)' }} />
      <p className="relative font-semibold text-[#333]" style={{ fontSize: '4cqw' }}>{a}</p>
    </div>
  )
}
