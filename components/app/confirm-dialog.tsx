'use client'

import { useCallback, useRef, useState, type ReactNode } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface ConfirmOptions {
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}

/**
 * In-app replacement for window.confirm. `const [confirm, dialog] = useConfirm()`, render
 * `dialog`, then `if (!(await confirm({ title }))) return`.
 */
export function useConfirm(): [(opts: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  const confirm = useCallback((o: ConfirmOptions) => {
    setOpts(o)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  const close = (ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setOpts(null)
  }

  const dialog = (
    <AlertDialog open={!!opts} onOpenChange={(open) => !open && close(false)}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl border-border bg-card p-6 shadow-lg">
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle className="font-serif text-xl">{opts?.title}</AlertDialogTitle>
          {opts?.description ? (
            <AlertDialogDescription className="leading-relaxed">{opts.description}</AlertDialogDescription>
          ) : (
            <AlertDialogDescription className="sr-only">Confirm or cancel this action.</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:gap-0">
          <AlertDialogCancel className={cn(buttonVariants({ variant: 'outline' }), 'mt-0')} onClick={() => close(false)}>
            {opts?.cancelLabel ?? 'Cancel'}
          </AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: opts?.destructive ? 'destructive' : 'default' })}
            onClick={() => close(true)}
          >
            {opts?.confirmLabel ?? 'Confirm'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return [confirm, dialog]
}
