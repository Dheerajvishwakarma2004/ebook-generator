// Resolves the active provider objects. Facades call these on every use so a
// runtime switch takes effect without re-importing modules.
import type { AuthBackend, DataBackend } from './types'
import { getBackend } from './provider'
import { firebaseAuthBackend } from './firebase/auth'
import { firebaseDataBackend } from './firebase/data'
import { customAuthBackend } from './custom/auth'
import { customDataBackend } from './custom/data'

export function getAuthBackend(): AuthBackend {
  return getBackend() === 'custom' ? customAuthBackend : firebaseAuthBackend
}

export function getDataBackend(): DataBackend {
  return getBackend() === 'custom' ? customDataBackend : firebaseDataBackend
}
