'use client'

// fetch wrapper for the custom backend: same-origin cookies plus the double-submit
// CSRF header on mutating requests.
const BASE = '/api/backend'
const CSRF_COOKIE = 'ebook_csrf'

export class BackendHttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string
  ) {
    super(message)
  }
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null
  const hit = document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${CSRF_COOKIE}=`))
  return hit ? decodeURIComponent(hit.slice(CSRF_COOKIE.length + 1)) : null
}

async function ensureCsrf(): Promise<string> {
  const existing = readCsrfCookie()
  if (existing) return existing
  const res = await fetch(`${BASE}/csrf`, { credentials: 'same-origin' })
  const body = (await res.json()) as { csrfToken: string }
  return readCsrfCookie() ?? body.csrfToken
}

export async function api<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
  const mutating = method !== 'GET'
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (mutating) headers['x-csrf-token'] = await ensureCsrf()
  let res: Response
  try {
    res = await fetch(`${BASE}/${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new BackendHttpError(0, 'Network error. Check your connection and try again.', 'auth/network-request-failed')
  }
  const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null
  if (!res.ok) {
    // A stale or missing CSRF cookie: fetch a fresh one and retry once
    if (retry && res.status === 403 && data?.error?.code === 'csrf') {
      document.cookie = `${CSRF_COOKIE}=; Max-Age=0; Path=/`
      return api<T>(method, path, body, false)
    }
    throw new BackendHttpError(res.status, data?.error?.message ?? `Request failed (${res.status})`, data?.error?.code)
  }
  return data as T
}
