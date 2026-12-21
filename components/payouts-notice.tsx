'use client'

import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { PAYOUTS_FUTURE_MESSAGE, REVENUE_PERK_NOTE } from '@/lib/revenue'

/** Disabled payouts control. Payouts are a future feature: nothing is paid out today. */
export default function PayoutsNotice({ compact = false }: { compact?: boolean }) {
  const noteId = useId()
  return (
    <div data-testid="payouts-notice" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-border bg-foreground/5 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          {PAYOUTS_FUTURE_MESSAGE}
        </span>
        {!compact && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled
            aria-disabled="true"
            aria-describedby={noteId}
            className="bg-transparent text-xs"
          >
            Withdraw earnings
          </Button>
        )}
      </div>
      <p id={noteId} className="text-[11px] text-muted-foreground">
        {REVENUE_PERK_NOTE} {PAYOUTS_FUTURE_MESSAGE}.
      </p>
    </div>
  )
}
