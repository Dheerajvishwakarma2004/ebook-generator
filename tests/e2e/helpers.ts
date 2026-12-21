import { expect, type Page, type TestInfo } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOT_DIR = path.join(process.cwd(), '.agents/screenshots')

/** Collect console errors and uncaught page errors; call assertClean() at the end of the test. */
export function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    // Chromium logs this when the test driver probes a sandbox="" preview iframe; the iframes
    // contain no scripts (see components/template-preview.tsx), so it is not an app error.
    if (m.text().startsWith('Blocked script execution in')) return
    errors.push(`console: ${m.text()} @ ${m.location().url}:${m.location().lineNumber}`)
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  // Every failed request (4xx/5xx) is recorded; tests that expect one remove it with allow()
  const failures: string[] = []
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)
  })
  return {
    errors,
    failures,
    /** Drop expected failures matching the pattern (e.g. /401 POST \/api\/backend\/auth\/login/). */
    allow(pattern: RegExp) {
      for (let i = failures.length - 1; i >= 0; i--) if (pattern.test(failures[i])) failures.splice(i, 1)
      for (let i = errors.length - 1; i >= 0; i--) if (/status of 4\d\d/.test(errors[i])) errors.splice(i, 1)
    },
    async assertNoFailedRequests() {
      expect(failures, 'failed network requests').toEqual([])
    },
    async assertClean() {
      await assertNoOverflow(page)
      expect(errors, 'console errors / page errors').toEqual([])
      expect(failures, 'failed network requests').toEqual([])
    },
  }
}

export async function assertNoOverflow(page: Page) {
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }))
  expect(scroll, `scrollWidth ${scroll} should be <= innerWidth ${inner}`).toBeLessThanOrEqual(inner)
}

export async function shot(page: Page, info: TestInfo, name: string) {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  await page.screenshot({ path: path.join(SHOT_DIR, `${info.project.name}-${name}.png`), fullPage: true })
}

export function uniqueUser(info: TestInfo, label = 'user') {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  return {
    name: `${label} ${id}`,
    email: `${label}-${info.project.name}-${id}@example.com`,
    password: 'Passw0rd!test',
  }
}

export type TestUser = ReturnType<typeof uniqueUser>

/** Sign up through the UI and finish onboarding; ends on /dashboard. */
export async function signUpAndOnboard(page: Page, user: TestUser) {
  await page.goto('/signup')
  await page.getByPlaceholder('John Doe').fill(user.name)
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('Min. 6 characters').fill(user.password)
  await page.getByPlaceholder('Re-enter your password').fill(user.password)
  await page.getByRole('button', { name: 'Create Account' }).click()
  await page.waitForURL(/\/onboarding/)
  // Guide step, role step, then profile step
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Complete Setup' }).click()
  await page.waitForURL(/\/dashboard/)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
}

export async function logOutFromDashboard(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.waitForURL((u) => u.pathname === '/')
}

export async function logIn(page: Page, user: TestUser) {
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('Enter your password').fill(user.password)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await page.waitForURL(/\/dashboard/)
}
