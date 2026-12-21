'use client'

import { isFirebaseConfigured } from '@/lib/firebase'
import { getBackend } from '@/lib/backend/provider'
import Notice from '@/components/app/notice'

/** Shown on auth pages when NEXT_PUBLIC_FIREBASE_* variables are missing. */
export default function FirebaseConfigNotice() {
  const backend = getBackend()
  if (backend !== 'firebase' || isFirebaseConfigured) return null
  return (
    <Notice tone="warning" role="alert" className="mb-4">
      Firebase is not configured, so sign in and sign up are unavailable on this backend. Copy{' '}
      <code className="font-mono text-xs">.env.local.example</code> to <code className="font-mono text-xs">.env.local</code> and
      fill in your project values. See docs/SETUP.md.
    </Notice>
  )
}
