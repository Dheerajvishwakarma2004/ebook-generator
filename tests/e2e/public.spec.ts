import { test, expect } from '@playwright/test'
import { watchErrors, shot } from './helpers'

test('home page loads with the built-in backend and no payout highlight', async ({ page }, info) => {
  const w = watchErrors(page)
  const res = await page.goto('/')
  expect(res?.ok()).toBeTruthy()
  await expect(page.locator('h1').first()).toBeVisible()
  await expect(page.getByTestId('backend-switcher')).toHaveCount(0)
  await shot(page, info, 'home')
  await w.assertClean()
})

test('library: search, category filter, empty state and template preview', async ({ page }, info) => {
  const w = watchErrors(page)
  await page.goto('/library')
  await expect(page.getByRole('heading', { name: 'Template library' })).toBeVisible()
  // Template cards are links to the detail page (they used to be buttons)
  const cards = page.getByTestId('template-card')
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

  await expect(cards.first()).toHaveAttribute('href', /^\/library\/.+/)
  await cards.first().click()
  await page.waitForURL(/\/library\/.+/)
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.getByText('Built-in').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in to use' })).toBeVisible()
  await shot(page, info, 'template-preview')
  await w.assertClean()
})

test('no backend switch is rendered and localStorage ebook.backend is ignored', async ({ page }, info) => {
  const w = watchErrors(page)
  await page.addInitScript(() => window.localStorage.setItem('ebook.backend', 'firebase'))
  for (const route of ['/', '/login', '/signup', '/library']) {
    await page.goto(route)
    await expect(page.getByTestId('backend-switcher')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Firebase', exact: true })).toHaveCount(0)
  }
  await page.goto('/login')
  // Still the built-in backend: no Firebase configuration notice, password reset unavailable
  await expect(page.getByRole('alert').filter({ hasText: 'Firebase is not configured' })).toHaveCount(0)
  await expect(page.getByText('Password reset is not available on this backend')).toBeVisible()
  await shot(page, info, 'no-switcher')
  await w.assertClean()
})
