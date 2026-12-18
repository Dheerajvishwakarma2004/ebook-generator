'use client'

import { isFirebaseConfigured } from '@/lib/firebase'
import { useBackend } from '@/lib/backend/provider'

/** Shown on auth pages when NEXT_PUBLIC_FIREBASE_* variables are missing. */
export default function FirebaseConfigNotice() {
  const [backend] = useBackend()
  if (backend !== 'firebase' || isFirebaseConfigured) return null
  return (
    <div
      className="mb-4 rounded-lg border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm text-yellow-400"
      role="alert"
    >
      Firebase is not configured, so sign in and sign up are unavailable on this backend. Use the switch above to try the built-in backend, or copy{' '}
      <code className="font-mono text-xs">.env.local.example</code> to{' '}
      <code className="font-mono text-xs">.env.local</code> and fill in your project values. See docs/SETUP.md.
    </div>
  )
}
