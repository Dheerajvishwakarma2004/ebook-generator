// Entry point of the custom backend. All logic lives in lib/server/api.ts.
import { handleBackendRequest } from '@/lib/server/api'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = handleBackendRequest
export const POST = handleBackendRequest
export const PUT = handleBackendRequest
export const PATCH = handleBackendRequest
export const DELETE = handleBackendRequest
