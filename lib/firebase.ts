// Initialize Firebase and export Firestore, Auth, Storage.
// Configuration is read from NEXT_PUBLIC_FIREBASE_* environment variables only.
// See .env.local.example. The app can be built without them; Firebase features
// fail with a clear error at runtime instead.
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app'
import { getAuth, connectAuthEmulator } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore'
import { getBackend } from '@/lib/backend/provider'
import { getStorage, connectStorageEmulator } from 'firebase/storage'

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
)

// Only complain when Firebase is the active backend; the built-in backend does not need it.
if (!isFirebaseConfigured && getBackend() === 'firebase') {
  console.warn(
    '[firebase] Missing NEXT_PUBLIC_FIREBASE_* environment variables. ' +
      'Copy .env.local.example to .env.local and fill in your Firebase project values.'
  )
}

// A placeholder apiKey lets the SDK initialise during builds without env vars.
const app: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(
      isFirebaseConfigured
        ? firebaseConfig
        : { apiKey: 'missing-config', projectId: 'missing-config', appId: 'missing-config' }
    )

export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)

// Connect to emulators in development (optional)
if (process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_USE_EMULATOR === 'true') {
  try {
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, 'localhost', 8080)
    connectStorageEmulator(storage, 'localhost', 9199)
  } catch {
    // Emulators already connected
  }
}

export default app
