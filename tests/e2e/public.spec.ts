import { test, expect } from '@playwright/test'
import { watchErrors, shot } from './helpers'

test('home page loads with the built-in backend and no payout highlight', async ({ page }, info) => {
  const w = watchErrors(page)
  const res = await page.goto('/')
  expect(res?.ok()).toBeTruthy()
  await expect(page.locator('h1').first()).toBeVisible()
  await expect(page.getByTestId('backend-switcher').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Built-in' }).first()).toHaveAttribute('aria-pressed', 'true')
  await shot(page, info, 'home')
  await w.assertClean()
})

test('library: search, category filter, empty state and template preview', async ({ page }, info) => {
  const w = watchErrors(page)
  await page.goto('/library')
  await expect(page.getByRole('heading', { name: 'Template library' })).toBeVisible()
  const cards = page.locator('main .grid > div')
  const total = await cards.count()
  expect(total).toBeGreaterThan(1)

  await page.getByLabel('Search templates').fill('zzzz-no-such-template')
  await expect(page.getByText('No templates match your search.')).toBeVisible()
  await page.getByLabel('Search templates').fill('')
  await expect(cards).toHaveCount(total)

  const category = page.getByLabel('Category')
  const options = await category.locator('option').allTextContents()
  expect(options.length).toBeGreaterThan(2)
  await category.selectOption(options[1])
  expect(await cards.count()).toBeLessThanOrEqual(total)
  expect(await cards.count()).toBeGreaterThan(0)
  await category.selectOption('All')

  await page.getByLabel('Sort by').selectOption('name')
  await shot(page, info, 'library')

  await cards.first().locator('button').first().click()
  await page.waitForURL(/\/library\/.+/)
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.getByText('Built-in').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in to use' })).toBeVisible()
  await shot(page, info, 'template-preview')
  await w.assertClean()
})

test('backend switcher: Firebase is disabled with a reason when unconfigured', async ({ page }, info) => {
  const w = watchErrors(page)
  await page.goto('/login')
  const firebase = page.getByRole('button', { name: 'Firebase' })
  await expect(firebase).toBeDisabled()
  await expect(firebase).toHaveAttribute('title', /not configured/i)
  await expect(page.getByRole('button', { name: 'Built-in' })).toHaveAttribute('aria-pressed', 'true')
  await shot(page, info, 'switcher')
  await w.assertClean()
})

test('Firebase selected but unconfigured shows a clear message on auth pages', async ({ page }, info) => {
  const w = watchErrors(page)
  await page.addInitScript(() => {
    // Seed once so the later switch back to the built-in backend survives its reload
    if (!window.sessionStorage.getItem('seeded')) {
      window.sessionStorage.setItem('seeded', '1')
      window.localStorage.setItem('ebook.backend', 'firebase')
    }
  })
  for (const route of ['/login', '/signup']) {
    await page.goto(route)
    await expect(page.getByRole('alert').filter({ hasText: 'Firebase is not configured' })).toBeVisible()
  }
  await shot(page, info, 'firebase-unconfigured')
  // The built-in option is still available to switch back
  await page.getByRole('button', { name: 'Built-in' }).click()
  await expect(page.getByText(/Switched to Built-in backend/)).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: 'Firebase is not configured' })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('ebook.backend'))).toBe('custom')
  await w.assertClean()
})
