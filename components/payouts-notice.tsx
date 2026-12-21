'use client'

import { useId } from 'react'
import { Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { PAYOUTS_FUTURE_MESSAGE, REVENUE_PERK_NOTE } from '@/lib/revenue'
import { cn } from '@/lib/utils'

/** Disabled payouts control. Payouts are a future feature: nothing is paid out today. */
export default function PayoutsNotice({ compact = false, className }: { compact?: boolean; className?: string }) {
  const noteId = useId()
  return (
    <div data-testid="payouts-notice" className={cn('rounded-lg border border-dashed border-primary/30 bg-primary-soft/60 p-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-md bg-card text-primary shadow-xs">
            <Wallet className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-foreground">Creator payouts</p>
            <Badge variant="soon" className="mt-0.5">Coming soon</Badge>
          </div>
        </div>
        {!compact && (
          <Button type="button" variant="outline" size="sm" disabled aria-disabled="true" aria-describedby={noteId}>
            Withdraw earnings
          </Button>
        )}
      </div>
      <p id={noteId} className="mt-3 text-xs leading-relaxed text-muted-foreground">
        {REVENUE_PERK_NOTE} <span className="font-medium text-foreground">{PAYOUTS_FUTURE_MESSAGE}.</span>
      </p>
    </div>
  )
}
