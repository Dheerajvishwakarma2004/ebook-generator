#!/usr/bin/env node
// pnpm check:firebase [--online] [--file path]
// Reads .env.local (then .env) and reports missing or malformed NEXT_PUBLIC_FIREBASE_*
// variables. Values are never printed. --online also asks Google whether the API key is
// accepted and belongs to the configured project (needs network; sends only the key).
import fs from 'node:fs'
import path from 'node:path'
import { checkFirebaseEnv, parseDotenv } from './firebase-config-check.mjs'

const args = process.argv.slice(2)
const fileArg = args.includes('--file') ? args[args.indexOf('--file') + 1] : null
const files = fileArg ? [fileArg] : ['.env.local', '.env']
const env = {}
const used = []
for (const f of files) {
  const p = path.resolve(f)
  if (!fs.existsSync(p)) continue
  used.push(f)
  for (const [k, v] of Object.entries(parseDotenv(fs.readFileSync(p, 'utf8')))) if (!(k in env)) env[k] = v
}
// Variables exported in the shell win, like in Next.js
for (const [k, v] of Object.entries(process.env)) {
  if (k.startsWith('NEXT_PUBLIC_') && v !== undefined) env[k] = { value: v }
}

console.log(used.length ? `Checked: ${used.join(', ')} and the shell environment` : 'No .env.local or .env found; checked the shell environment only')
const { backend, results, errors } = checkFirebaseEnv(env)
const icon = { ok: 'OK  ', missing: 'MISS', malformed: 'BAD ', warning: 'WARN' }
for (const r of results) console.log(`${icon[r.status]} ${r.name}: ${r.message}`)

if (args.includes('--online') && backend === 'firebase' && errors === 0) {
  const key = env.NEXT_PUBLIC_FIREBASE_API_KEY.value
  try {
    const res = await fetch(`https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(key)}`)
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      console.log(`BAD  online: Google rejected the API key (${body?.error?.message ?? res.status}). Check API key restrictions and that Authentication is enabled.`)
      process.exitCode = 1
    } else if (body.projectId && body.projectId !== env.NEXT_PUBLIC_FIREBASE_PROJECT_ID.value) {
      console.log('BAD  online: the API key belongs to a different project than NEXT_PUBLIC_FIREBASE_PROJECT_ID')
      process.exitCode = 1
    } else {
      console.log('OK   online: API key accepted and matches the project ID')
      const domains = body.authorizedDomains ?? []
      console.log(`INFO online: ${domains.length} authorized domain(s) for sign-in. Add your deployed host under Authentication > Settings if it is missing.`)
    }
  } catch {
    console.log('WARN online: could not reach Google (offline?)')
  }
}

if (errors > 0) {
  console.log(`\n${errors} problem(s). Fix them in .env.local, then restart or rebuild (NEXT_PUBLIC_* values are inlined at build time).`)
  process.exitCode = 1
} else {
  console.log(backend === 'firebase' ? '\nFirebase configuration looks valid.' : '\nBuilt-in backend selected; Firebase variables are not required.')
}
