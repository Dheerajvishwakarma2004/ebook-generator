'use client'

// Active backend selection. Default comes from NEXT_PUBLIC_BACKEND (firebase|custom,
// default firebase). A user choice persisted in localStorage overrides it at runtime.
import { useSyncExternalStore } from 'react'
import type { BackendId } from './types'

export const BACKEND_STORAGE_KEY = 'ebook.backend'
export const BACKEND_CHANGE_EVENT = 'ebook:backend-change'

function parse(value: string | null | undefined): BackendId | null {
  return value === 'firebase' || value === 'custom' ? value : null
}

export function getDefaultBackend(): BackendId {
  return parse(process.env.NEXT_PUBLIC_BACKEND) ?? 'firebase'
}

export function getBackend(): BackendId {
  if (typeof window !== 'undefined') {
    try {
      const stored = parse(window.localStorage.getItem(BACKEND_STORAGE_KEY))
      if (stored) return stored
    } catch {
      // localStorage can be blocked; fall back to the default
    }
  }
  return getDefaultBackend()
}

export function setBackend(id: BackendId) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BACKEND_STORAGE_KEY, id)
  } catch {
    // ignore: the choice just will not persist
  }
  window.dispatchEvent(new CustomEvent(BACKEND_CHANGE_EVENT, { detail: id }))
}

/** Remove the user override so the build-time default applies again. */
export function clearBackendChoice() {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(BACKEND_STORAGE_KEY)
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent(BACKEND_CHANGE_EVENT, { detail: getDefaultBackend() }))
}

export function subscribeToBackendChange(listener: () => void) {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (e: StorageEvent) => {
    if (e.key === BACKEND_STORAGE_KEY) listener()
  }
  window.addEventListener(BACKEND_CHANGE_EVENT, listener)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(BACKEND_CHANGE_EVENT, listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** React hook: [activeBackend, setBackend]. Server render uses the build-time default. */
export function useBackend(): [BackendId, (id: BackendId) => void] {
  const id = useSyncExternalStore(subscribeToBackendChange, getBackend, getDefaultBackend)
  return [id, setBackend]
}
