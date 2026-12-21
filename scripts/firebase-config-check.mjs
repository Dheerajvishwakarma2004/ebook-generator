// Pure checks for the NEXT_PUBLIC_FIREBASE_* configuration. Never returns or prints
// values, only the variable name and what is wrong with it. Used by check-firebase.mjs
// and tests/check-firebase.test.ts.

export const FIREBASE_VARS = [
  {
    name: 'NEXT_PUBLIC_FIREBASE_API_KEY',
    required: true,
    pattern: /^AIza[0-9A-Za-z_-]{35}$/,
    hint: 'Web API key: 39 characters starting with "AIza" (Project settings > General > Your apps)',
  },
  {
    name: 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
    required: true,
    pattern: /^(?!https?:\/\/)[a-z0-9-]+(\.[a-z0-9-]+)+$/i,
    hint: 'host name only, usually <project-id>.firebaseapp.com (no https://, no trailing slash)',
  },
  {
    name: 'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
    required: true,
    pattern: /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/,
    hint: 'project ID (6 to 30 lowercase letters, digits, hyphens), not the project name or number',
  },
  {
    name: 'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET',
    required: false,
    pattern: /^[a-z0-9][a-z0-9._-]*\.(appspot\.com|firebasestorage\.app)$/,
    hint: '<project-id>.appspot.com or <project-id>.firebasestorage.app (no gs://)',
  },
  {
    name: 'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
    required: true,
    pattern: /^\d{6,20}$/,
    hint: 'digits only (the project number)',
  },
  {
    name: 'NEXT_PUBLIC_FIREBASE_APP_ID',
    required: true,
    pattern: /^1:\d{6,20}:web:[0-9a-f]{6,40}$/,
    hint: 'web app ID like 1:<project-number>:web:<hex>; an android/ios app ID will not work',
  },
]

/**
 * Parses dotenv text (KEY=VALUE, # comments, optional quotes).
 * @param {string} text
 * @returns {Record<string, {value: string, quoted?: boolean, raw?: string} | undefined>}
 */
export function parseDotenv(text) {
  /** @type {Record<string, {value: string, quoted?: boolean, raw?: string} | undefined>} */
  const out = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!m) continue
    let value = m[2]
    const quoted = /^(['"])(.*)\1$/.exec(value)
    if (quoted) value = quoted[2]
    else value = value.replace(/\s+#.*$/, '')
    out[m[1]] = { value, quoted: !!quoted, raw: m[2] }
  }
  return out
}

/**
 * @param {Record<string, {value: string, quoted?: boolean, raw?: string} | undefined>} env
 * @returns {{ backend: string, results: Array<{ name: string, status: 'ok'|'missing'|'malformed'|'warning', message: string }>, errors: number }}
 */
export function checkFirebaseEnv(env) {
  const results = []
  const backendEntry = env.NEXT_PUBLIC_BACKEND
  const backend = backendEntry?.value?.trim() || 'firebase'
  if (backendEntry && !['firebase', 'custom'].includes(backendEntry.value.trim())) {
    results.push({ name: 'NEXT_PUBLIC_BACKEND', status: 'malformed', message: 'must be "firebase" or "custom"' })
  } else {
    results.push({ name: 'NEXT_PUBLIC_BACKEND', status: 'ok', message: `backend: ${backend}${backendEntry ? '' : ' (default)'}` })
  }
  const needed = backend === 'firebase'

  for (const v of FIREBASE_VARS) {
    const entry = env[v.name]
    const value = entry?.value ?? ''
    if (!value) {
      const status = v.required && needed ? 'missing' : 'warning'
      results.push({ name: v.name, status, message: v.required && needed ? `not set. Expected: ${v.hint}` : 'not set (optional here)' })
      continue
    }
    if (value !== value.trim()) {
      results.push({ name: v.name, status: 'malformed', message: 'has leading or trailing spaces' })
      continue
    }
    if (/^(your|xxx|changeme|<)/i.test(value)) {
      results.push({ name: v.name, status: 'malformed', message: 'still holds a placeholder' })
      continue
    }
    if (!v.pattern.test(value)) {
      results.push({ name: v.name, status: needed || v.required ? 'malformed' : 'warning', message: `does not look right. Expected: ${v.hint}` })
      continue
    }
    results.push({ name: v.name, status: 'ok', message: 'looks valid' })
  }

  // Cross checks between values (still without printing them)
  const get = (n) => env[n]?.value?.trim() ?? ''
  const appId = get('NEXT_PUBLIC_FIREBASE_APP_ID')
  const sender = get('NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID')
  const project = get('NEXT_PUBLIC_FIREBASE_PROJECT_ID')
  const domain = get('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN')
  const valid = (n) => results.some((r) => r.name === n && r.status === 'ok')
  if (valid('NEXT_PUBLIC_FIREBASE_APP_ID') && valid('NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID') && appId.split(':')[1] !== sender) {
    results.push({ name: 'NEXT_PUBLIC_FIREBASE_APP_ID', status: needed ? 'malformed' : 'warning', message: 'project number in the app ID differs from MESSAGING_SENDER_ID (values from two different projects?)' })
  }
  if (project && domain && /\.(firebaseapp\.com|web\.app)$/.test(domain) && !domain.startsWith(`${project}.`)) {
    results.push({ name: 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', status: 'warning', message: 'does not start with the project ID (fine for a custom domain, otherwise check for a copy-paste mix-up)' })
  }

  const emu = env.NEXT_PUBLIC_USE_EMULATOR?.value
  if (emu && !['true', 'false'].includes(emu)) {
    results.push({ name: 'NEXT_PUBLIC_USE_EMULATOR', status: 'malformed', message: 'must be true or false' })
  } else if (emu === 'true') {
    results.push({ name: 'NEXT_PUBLIC_USE_EMULATOR', status: 'warning', message: 'true: the dev server talks to local emulators, not your project' })
  }

  const errors = results.filter((r) => r.status === 'missing' || r.status === 'malformed').length
  return { backend, results, errors }
}
