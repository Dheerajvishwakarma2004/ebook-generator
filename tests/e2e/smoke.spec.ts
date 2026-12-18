import { test, expect } from '@playwright/test'

test('home page loads', async ({ page }) => {
  const res = await page.goto('/')
  expect(res?.ok()).toBeTruthy()
  await expect(page.locator('body')).toBeVisible()
  await expect(page.locator('h1').first()).toBeVisible()
})
