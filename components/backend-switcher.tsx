'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { isFirebaseConfigured } from '@/lib/firebase'
import { logOut } from '@/lib/auth'
import { useBackend } from '@/lib/backend/provider'
import type { BackendId } from '@/lib/backend/types'
import { cn } from '@/lib/utils'

const LABELS: Record<BackendId, string> = { firebase: 'Firebase', custom: 'Built-in' }
const TOAST_KEY = 'ebook.backend.toast'

type Health = 'unknown' | 'ok' | 'down'

/**
 * Segmented control that switches between the Firebase backend and the built-in
 * (SQLite) backend. The choice is stored in localStorage by setBackend().
 * Data is not migrated between backends.
 */
export default function BackendSwitcher({ className }: { className?: string }) {
  const [backend, setBackend] = useBackend()
  const [health, setHealth] = useState<Health>('unknown')
  const [switching, setSwitching] = useState(false)

  // Show the confirmation that was queued before the reload
  useEffect(() => {
    try {
      const msg = window.sessionStorage.getItem(TOAST_KEY)
      if (msg) {
        window.sessionStorage.removeItem(TOAST_KEY)
        toast.success(msg)
      }
    } catch {
      // sessionStorage blocked
    }
  }, [])

  // Probe the built-in backend so the option can be disabled when it is down
  useEffect(() => {
    let cancelled = false
    fetch('/api/backend/health', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('unhealthy'))))
      .then(() => !cancelled && setHealth('ok'))
      .catch(() => !cancelled && setHealth('down'))
    return () => {
      cancelled = true
    }
  }, [])

  const unavailable: Record<BackendId, string | null> = {
    firebase: isFirebaseConfigured ? null : 'Firebase is not configured (see docs/SETUP.md)',
    custom: health === 'down' ? 'The built-in backend is not reachable' : null,
  }

  async function choose(next: BackendId) {
    if (next === backend || switching || unavailable[next]) return
    setSwitching(true)
    try {
      // Sign out of the backend we are leaving; sessions are not shared
      await logOut()
    } catch {
      // nothing to sign out of, or the old backend is unreachable
    }
    try {
      window.sessionStorage.setItem(TOAST_KEY, `Switched to ${LABELS[next]} backend. Your data is not migrated between backends.`)
    } catch {
      // ignore
    }
    setBackend(next)
    window.location.reload()
  }

  return (
    <div
      className={cn('flex items-center gap-2', className)}
      data-testid="backend-switcher"
      title="Data is not migrated between backends"
    >
      <span className="hidden text-xs text-muted-foreground lg:inline">Backend</span>
      <div role="group" aria-label="Backend" className="inline-flex rounded-lg border border-border p-0.5">
        {(['firebase', 'custom'] as BackendId[]).map((id) => {
          const reason = unavailable[id]
          const active = backend === id
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              disabled={switching || (!active && !!reason)}
              title={reason ?? `${LABELS[id]} backend. Data is not migrated between backends.`}
              onClick={() => choose(id)}
              className={cn(
                'min-h-8 rounded-md px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {LABELS[id]}
            </button>
          )
        })}
      </div>
    </div>
  )
}
