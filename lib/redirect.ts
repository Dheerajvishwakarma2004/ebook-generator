// Safe post-auth redirect handling. Only same-origin relative paths are allowed,
// which prevents open-redirect abuse through the ?redirect= query parameter.

export function safeRedirect(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value) return fallback
  // Must be a path starting with a single slash. Reject "//host", "/\host" and any scheme.
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback
  if (/[\u0000-\u001f]/.test(value)) return fallback
  return value
}

// Build the target URL from the login/signup/onboarding query string.
// Supports the legacy pair: ?redirect=/editor&template=<id>
export function resolveRedirect(search: URLSearchParams, fallback = '/dashboard'): string {
  const target = safeRedirect(search.get('redirect'), fallback)
  const template = search.get('template')
  if (template && !target.includes('?')) {
    return `${target}?template=${encodeURIComponent(template)}`
  }
  return target
}

// Query string to forward the redirect through login -> onboarding.
export function redirectQuery(target: string): string {
  return target === '/dashboard' ? '' : `?redirect=${encodeURIComponent(target)}`
}
