import { test, expect } from '@playwright/test'
import { watchErrors, shot, uniqueUser, signUpAndOnboard, logOutFromDashboard, logIn } from './helpers'

test('signup validation, wrong password, signup, logout and login', async ({ page }, info) => {
  const w = watchErrors(page)
  const user = uniqueUser(info)

  // Validation
  await page.goto('/signup')
  await page.getByPlaceholder('John Doe').fill('A')
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('Min. 6 characters').fill(user.password)
  await page.getByPlaceholder('Re-enter your password').fill(user.password)
  await page.getByRole('button', { name: 'Create Account' }).click()
  await expect(page.getByText('Name must be at least 2 characters.')).toBeVisible()
  await page.getByPlaceholder('John Doe').fill(user.name)
  await page.getByPlaceholder('Re-enter your password').fill('different-pass')
  await page.getByRole('button', { name: 'Create Account' }).click()
  await expect(page.getByText('Passwords do not match.')).toBeVisible()
  await shot(page, info, 'signup-validation')

  await signUpAndOnboard(page, user)
  await shot(page, info, 'dashboard-empty')

  // Duplicate email is rejected
  await logOutFromDashboard(page)
  await page.goto('/signup')
  await page.getByPlaceholder('John Doe').fill(user.name)
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('Min. 6 characters').fill(user.password)
  await page.getByPlaceholder('Re-enter your password').fill(user.password)
  await page.getByRole('button', { name: 'Create Account' }).click()
  await expect(page.locator('.text-destructive').first()).toBeVisible()

  // Wrong password, then the right one
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('Enter your password').fill('wrong-password')
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page.locator('.text-destructive').first()).toBeVisible()
  await expect(page).toHaveURL(/\/login/)
  await shot(page, info, 'login-wrong-password')

  await logIn(page, user)
  await expect(page.getByText(`Welcome, ${user.name}`)).toBeVisible()

  // Session survives a reload; protected route stays reachable
  await page.reload()
  await expect(page.getByText(`Welcome, ${user.name}`)).toBeVisible()
  await logOutFromDashboard(page)
  await page.goto('/dashboard')
  await page.waitForURL(/\/login/)
  // Negative auth paths (401/409) make the browser log failed resource loads; those are expected here
  const real = w.errors.filter((e) => !/status of 4\d\d/.test(e))
  w.errors.length = 0
  w.errors.push(...real)
  await w.assertClean()
})

test('login page does not offer a password reset on the built-in backend', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByText('Forgot password?')).toHaveCount(0)
  await expect(page.getByText('Password reset is not available on this backend')).toBeVisible()
  await expect(page.getByText('Password reset email sent')).toHaveCount(0)
})

test('reloading /dashboard while signed in stays on /dashboard', async ({ page }, info) => {
  const w = watchErrors(page)
  await signUpAndOnboard(page, uniqueUser(info))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/dashboard')
  await w.assertClean()
})
