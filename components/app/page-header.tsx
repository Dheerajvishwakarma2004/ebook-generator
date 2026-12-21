import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface PageHeaderProps {
  eyebrow?: ReactNode
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
  children?: ReactNode
}

/** Title block at the top of a page: eyebrow, serif h1, description and actions. */
export default function PageHeader({ eyebrow, title, description, actions, className, children }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-col gap-5 md:flex-row md:items-end md:justify-between', className)}>
      <div className="min-w-0 max-w-2xl">
        {eyebrow && <p className="type-eyebrow mb-2">{eyebrow}</p>}
        <h1 className="type-h1 break-words">{title}</h1>
        {description && <div className="mt-2 text-base leading-relaxed text-muted-foreground">{description}</div>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 md:justify-end">{actions}</div>}
    </div>
  )
}
