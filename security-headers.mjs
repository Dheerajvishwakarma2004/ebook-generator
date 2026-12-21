// Security headers for every response (used by next.config.mjs, tested in
// tests/security-headers.test.ts). Plain ESM so next.config can import it.
//
// script-src keeps 'unsafe-inline' because the App Router inlines its hydration data
// in <script> tags on statically rendered pages; a nonce-based policy would make every
// page dynamic. All user text is escaped (React, lib/ebook/html.ts) and book previews
// render in sandboxed iframes without scripts, so this is defence in depth.

/** @param {{ dev?: boolean, emulator?: boolean }} [opts] */
export function contentSecurityPolicy(opts = {}) {
  const connect = [
    "'self'",
    'https://*.googleapis.com',
    'https://*.firebaseio.com',
    'wss://*.firebaseio.com',
    'https://*.firebaseapp.com',
  ]
  if (opts.emulator || opts.dev) connect.push('http://127.0.0.1:*', 'http://localhost:*', 'ws://127.0.0.1:*', 'ws://localhost:*')
  const script = ["'self'", "'unsafe-inline'", 'https://apis.google.com']
  if (opts.dev) script.push("'unsafe-eval'")
  return [
    "default-src 'self'",
    `script-src ${script.join(' ')}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    `connect-src ${connect.join(' ')}`,
    // Google sign-in (Firebase) opens its auth handler in a frame/popup
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://apis.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

/** @param {{ dev?: boolean, emulator?: boolean }} [opts] */
export function securityHeaders(opts = {}) {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(opts) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
    // same-origin-allow-popups keeps the Firebase Google sign-in popup working
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    // Ignored by browsers on plain HTTP; enforces HTTPS once served over TLS
    { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  ]
}
