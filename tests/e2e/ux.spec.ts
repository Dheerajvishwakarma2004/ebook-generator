import { expect, test, type Page } from '@playwright/test'
import { assertNoOverflow, signUpAndOnboard, uniqueUser } from './helpers'

const WIDTHS = [375, 768, 1280]

/** Every visible link, button and form control must expose an accessible name. */
async function assertAccessibleNames(page: Page) {
  const missing = await page.evaluate(() => {
    const bad: string[] = []
    document.querySelectorAll('a[href],button,input,select,textarea,[role=button]').forEach((node) => {
      const el = node as HTMLInputElement
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.type === 'hidden') return
      if (!el.getBoundingClientRect().width) return
      const labelledby = el.getAttribute('aria-labelledby')
      const name =
        el.getAttribute('aria-label') ||
        (labelledby && document.getElementById(labelledby)?.textContent) ||
        (el.labels && el.labels.length ? el.labels[0].textContent : '') ||
        (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? '' : el.innerText || el.getAttribute('title') || '')
      if (!name || !name.trim()) bad.push(el.outerHTML.slice(0, 100))
    })
    return bad
  })
  expect(missing, 'elements without accessible name').toEqual([])
}

test.describe('ux audit', () => {
  test('public pages: no overflow and accessible names at 375, 768, 1280', async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      for (const url of ['/', '/library', '/login', '/signup']) {
        await page.goto(url)
        await expect(page.locator('h1').first()).toBeVisible()
        await assertNoOverflow(page)
        await assertAccessibleNames(page)
      }
    }
  })

  test('keyboard focus is visible on tab', async ({ page }) => {
    await page.goto('/login')
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab')
    const outline = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement
      const cs = getComputedStyle(el)
      const hasRing = cs.boxShadow !== 'none' && cs.boxShadow !== ''
      const hasOutline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
      return { tag: el.tagName, visible: hasRing || hasOutline }
    })
    expect(outline.tag).not.toBe('BODY')
    expect(outline.visible).toBe(true)
  })

  test('login and signup show inline validation messages', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Sign In' }).click()
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toContainText('Please enter your email')
    await page.getByLabel('Email').fill('not-an-email')
    await page.getByRole('button', { name: 'Sign In' }).click()
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toContainText('valid email')
    await page.getByLabel('Email').fill('a@example.com')
    await page.getByRole('button', { name: 'Sign In' }).click()
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toContainText('enter your password')

    await page.goto('/signup')
    await page.getByRole('button', { name: 'Create Account' }).click()
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toContainText('enter your name')
    await page.getByLabel('Full Name').fill('Test User')
    await page.getByLabel('Email').fill('t@example.com')
    await page.getByLabel('Password', { exact: true }).fill('abc')
    await page.getByRole('button', { name: 'Create Account' }).click()
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toContainText('at least 6 characters')
  })

  test('template builder: keyboard flow, step labels and names at all widths', async ({ page }, info) => {
    await signUpAndOnboard(page, uniqueUser(info, 'ux'))
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/template-builder')
      await expect(page.getByRole('heading', { name: 'Create Template' })).toBeVisible()

      const step1 = page.getByRole('button', { name: 'Step 1: info' })
      await expect(step1).toHaveAttribute('aria-current', 'step')
      await expect(page.getByRole('button', { name: 'Step 2: design' })).not.toHaveAttribute('aria-current', 'step')
      await assertNoOverflow(page)
      await assertAccessibleNames(page)

      // Keyboard: focus step 2 and activate it with Enter
      await page.getByRole('button', { name: 'Step 2: design' }).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: 'Step 2: design' })).toHaveAttribute('aria-current', 'step')
      await assertAccessibleNames(page)

      await page.getByRole('button', { name: 'Step 3: content' }).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByLabel('Chapter title').first()).toBeVisible()
      await assertAccessibleNames(page)
      await assertNoOverflow(page)

      // LaTeX mode
      await page.getByRole('button', { name: 'LaTeX code' }).click()
      await expect(page.getByLabel('LaTeX code')).toBeVisible()
      await assertAccessibleNames(page)
      await assertNoOverflow(page)
    }
  })

  test('dashboard, onboarding and editor have no overflow or unnamed controls', async ({ page }, info) => {
    await signUpAndOnboard(page, uniqueUser(info, 'ux'))
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      for (const url of ['/dashboard', '/editor']) {
        await page.goto(url)
        await page.waitForLoadState('networkidle')
        await assertNoOverflow(page)
        await assertAccessibleNames(page)
      }
    }
  })
})
