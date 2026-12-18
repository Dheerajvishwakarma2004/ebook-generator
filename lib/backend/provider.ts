// Active backend selection. The only switch is NEXT_PUBLIC_BACKEND (firebase|custom,
// default firebase). It is inlined at build time, so changing it needs a rebuild or restart.
import type { BackendId } from './types'

let warned = false

export function parseBackend(value: string | null | undefined): BackendId {
  if (value === 'firebase' || value === 'custom') return value
  if (value && !warned && process.env.NODE_ENV !== 'production') {
    warned = true
    console.warn('NEXT_PUBLIC_BACKEND must be "firebase" or "custom". Falling back to "firebase".')
  }
  return 'firebase'
}

export function getBackend(): BackendId {
  return parseBackend(process.env.NEXT_PUBLIC_BACKEND)
}
