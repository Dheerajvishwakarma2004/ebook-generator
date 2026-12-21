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

/** Sign out from the site header: the account menu on wide screens, the mobile menu below md. */
export async function signOutFromHeader(page: Page) {
  const account = page.getByRole('button', { name: 'Account menu' })
  const mobileMenu = page.getByRole('button', { name: 'Open menu' })
  // The header shows a placeholder until the session is known
  await expect(account.or(mobileMenu)).toBeVisible()
  if (await account.isVisible()) {
    await account.click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
  } else {
    await mobileMenu.click()
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Sign out' }).click()
  }
  await page.waitForURL((u) => u.pathname === '/')
}

export const logOutFromDashboard = signOutFromHeader

/** Answer the in-app confirmation dialog (components/app/confirm-dialog.tsx). */
export async function answerConfirm(page: Page, button: string | RegExp) {
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: button }).click()
  await expect(dialog).toBeHidden()
}

/** Open the editor's Export menu (the visible one: header on desktop, bottom bar on mobile). */
export async function openExportMenu(page: Page) {
  await page.getByRole('button', { name: /^Export/ }).filter({ visible: true }).click()
  await expect(page.getByRole('menu')).toBeVisible()
}

/** Pick an Export menu item, e.g. "Download EPUB". */
export async function exportItem(page: Page, name: string) {
  await openExportMenu(page)
  await page.getByRole('menuitem', { name }).click()
}

export async function logIn(page: Page, user: TestUser) {
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('Enter your password').fill(user.password)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await page.waitForURL(/\/dashboard/)
}
