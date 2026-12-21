import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description?: ReactNode
  actions?: ReactNode
  className?: string
}

export default function EmptyState({ icon, title, description, actions, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center rounded-xl border border-dashed border-input bg-card/60 px-6 py-12 text-center sm:py-16', className)}>
      {icon && (
        <div aria-hidden="true" className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary [&_svg]:h-6 [&_svg]:w-6">
          {icon}
        </div>
      )}
      <h2 className="font-serif text-xl font-semibold text-foreground">{title}</h2>
      {description && <div className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{description}</div>}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  )
}
