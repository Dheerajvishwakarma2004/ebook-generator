import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import type { EBookTemplate } from '@/lib/templates'
import BookCover from './book-cover'

interface TemplateCardProps {
  template: EBookTemplate
  /** Where the card goes: the editor (home) or the template detail page (library). */
  href: string
  /** Call to action shown under the description. */
  cta?: string
  /** Community templates: creator and usage line. */
  creatorName?: string
  usageCount?: number
}

/** A template as a link card: real cover preview, name, category and description. */
export default function TemplateCard({ template, href, cta = 'View template', creatorName, usageCount }: TemplateCardProps) {
  return (
    <Link
      href={href}
      data-testid="template-card"
      className="group flex h-full flex-col rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
    >
      <div className="relative rounded-lg bg-surface-sunken px-[14%] py-[10%] transition-colors group-hover:bg-accent">
        <BookCover template={template} className="transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:shadow-lg" />
      </div>
      <div className="flex flex-1 flex-col pt-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-[15px] font-semibold leading-snug text-foreground group-hover:text-primary">{template.name}</h3>
        </div>
        <p className="mt-0.5 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{template.category}</p>
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{template.description}</p>
        {creatorName !== undefined && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            By {creatorName || 'Anonymous'} · {usageCount ?? 0} {usageCount === 1 ? 'use' : 'uses'}
          </p>
        )}
        <span className="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-medium text-primary">
          {cta}
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  )
}
