import type { ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

const TONES = {
  info: { box: 'border-primary/20 bg-primary-soft text-foreground', icon: 'text-primary', Icon: Info },
  success: { box: 'border-success/25 bg-success-soft text-success', icon: 'text-success', Icon: CheckCircle2 },
  warning: { box: 'border-warning/25 bg-warning-soft text-warning', icon: 'text-warning', Icon: TriangleAlert },
  error: { box: 'border-destructive/25 bg-destructive-soft text-destructive', icon: 'text-destructive', Icon: AlertCircle },
} as const

interface NoticeProps {
  tone?: keyof typeof TONES
  title?: string
  children: ReactNode
  className?: string
  /** alert for errors, status for confirmations; omit for static information */
  role?: 'alert' | 'status'
  action?: ReactNode
}

/** Inline message banner. Errors pass role="alert". */
export default function Notice({ tone = 'info', title, children, className, role, action }: NoticeProps) {
  const t = TONES[tone]
  return (
    <div role={role} className={cn('flex items-start gap-3 rounded-lg border px-4 py-3 text-sm leading-relaxed', t.box, className)}>
      <t.Icon aria-hidden="true" className={cn('mt-0.5 h-4 w-4 shrink-0', t.icon)} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
      {action}
    </div>
  )
}
