import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { checkFirebaseEnv, parseDotenv } from '../scripts/firebase-config-check.mjs'

const good = `
NEXT_PUBLIC_BACKEND=firebase
NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSyA1234567890abcdefghijklmnopqrstuv
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=my-ebooks.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=my-ebooks
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=my-ebooks.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=123456789012
NEXT_PUBLIC_FIREBASE_APP_ID="1:123456789012:web:abcdef123456"
`

describe('check:firebase', () => {
  it('accepts a well-formed config', () => {
    const r = checkFirebaseEnv(parseDotenv(good))
    expect(r.errors).toBe(0)
    expect(r.results.every((x) => x.status === 'ok')).toBe(true)
  })

  it('reports missing and malformed values', () => {
    const env = parseDotenv(
      good
        .replace(/API_KEY=.*/, 'API_KEY=')
        .replace(/AUTH_DOMAIN=.*/, 'AUTH_DOMAIN=https://my-ebooks.firebaseapp.com/')
        .replace(/APP_ID=.*/, 'APP_ID=1:999999999:android:abc')
    )
    const r = checkFirebaseEnv(env)
    const by = Object.fromEntries(r.results.map((x) => [x.name, x.status]))
    expect(by.NEXT_PUBLIC_FIREBASE_API_KEY).toBe('missing')
    expect(by.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN).toBe('malformed')
    expect(by.NEXT_PUBLIC_FIREBASE_APP_ID).toBe('malformed')
    expect(r.errors).toBe(3)
  })

  it('flags values from two projects', () => {
    const r = checkFirebaseEnv(parseDotenv(good.replace('SENDER_ID=123456789012', 'SENDER_ID=555555555555')))
    expect(r.results.some((x) => /two different projects/.test(x.message))).toBe(true)
  })

  it('does not require Firebase values on the built-in backend', () => {
    const r = checkFirebaseEnv(parseDotenv('NEXT_PUBLIC_BACKEND=custom'))
    expect(r.errors).toBe(0)
  })

  it('never prints values', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbcheck-'))
    const file = path.join(dir, '.env.local')
    fs.writeFileSync(file, good.replace('my-ebooks.firebaseapp.com', 'secret-host.example'))
    const out = execFileSync('node', ['scripts/check-firebase.mjs', '--file', file], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', NODE_ENV: 'test' } })
    expect(out).not.toContain('AIzaSyA1234567890')
    expect(out).not.toContain('secret-host')
    expect(out).not.toContain('123456789012')
    expect(out).toContain('Firebase configuration looks valid')
  })
})
