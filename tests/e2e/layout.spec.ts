// Layout and navigation checks for the redesigned UI: mobile menu, account menu, no
// horizontal overflow and 44 px touch targets on every page, and axe accessibility scans.
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { assertNoOverflow, signUpAndOnboard, uniqueUser, watchErrors } from './helpers'

const WIDTHS = [375, 768, 1280]

/** Every visible control (except links inside running text) is at least 44 x 44 px on phones. */
async function assertTapTargets(page: Page) {
  const small = await page.evaluate(() => {
    const bad: string[] = []
    document.querySelectorAll('a[href],button,select,input:not([type=checkbox]):not([type=radio]):not([type=hidden]),[role=tab]').forEach((node) => {
      const el = node as HTMLElement
      if (el.closest('p, li p, [data-sonner-toaster], [aria-hidden=true]')) return
      if (el.closest('.sr-only') || el.classList.contains('sr-only')) return
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      if (!r.width || !r.height || cs.visibility === 'hidden') return
      if (r.height < 43.5 || r.width < 43.5) bad.push(`${Math.round(r.width)}x${Math.round(r.height)} ${el.outerHTML.slice(0, 90)}`)
    })
    return bad
  })
  expect(small, 'touch targets smaller than 44 px').toEqual([])
}

/** axe-core WCAG 2.1 A/AA scan; serious and critical violations fail the test. */
async function assertAxe(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // Preview iframes are sandboxed without scripts, so axe cannot run inside them
    .exclude('iframe')
    .analyze()
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${label}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)
  expect(serious, 'serious/critical axe violations').toEqual([])
}

test.describe('navigation', () => {
  test('mobile menu opens, lists the main links and navigates', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'mobile menu is shown below the md breakpoint')
    const w = watchErrors(page)
    await page.goto('/')
    // Desktop navigation is hidden on phones; the menu button replaces it
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()
    await page.getByRole('button', { name: 'Open menu' }).click()
    const menu = page.getByRole('dialog', { name: 'Menu' })
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Get started' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Sign in' })).toBeVisible()
    await menu.getByRole('link', { name: 'Library' }).click()
    await page.waitForURL(/\/library$/)
    await expect(menu).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Template library' })).toBeVisible()

    // Escape closes it and returns focus to the trigger
    await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused()

    // Signed in: dashboard and create template links, current page marked
    await signUpAndOnboard(page, uniqueUser(info, 'menu'))
    await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(menu.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    await menu.getByRole('link', { name: 'Create template' }).click()
    await page.waitForURL(/\/template-builder/)
    await expect(page.getByRole('heading', { name: 'Create Template' })).toBeVisible()
    await w.assertClean()
  })

  test('desktop header shows main navigation and an account menu', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop navigation is shown from the md breakpoint')
    const w = watchErrors(page)
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden()
    const nav = page.getByRole('navigation', { name: 'Main' })
    await nav.getByRole('link', { name: 'Library' }).click()
    await page.waitForURL(/\/library$/)
    await expect(nav.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page')

    await signUpAndOnboard(page, uniqueUser(info, 'acct'))
    await page.getByRole('button', { name: 'Account menu' }).click()
    await expect(page.getByRole('menuitem', { name: 'Dashboard' })).toBeVisible()
    await page.getByRole('menuitem', { name: 'Create template' }).click()
    await page.waitForURL(/\/template-builder/)
    await w.assertClean()
  })

  test('home template cards are links and category chips wrap instead of scrolling', async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const card = page.getByTestId('template-card').first()
      await expect(card).toHaveAttribute('href', /\/login\?redirect=%2Feditor%3Ftemplate%3D/)
      // No element scrolls sideways (the old chip row did)
      const scrollers = await page.evaluate(() =>
        Array.from(document.querySelectorAll('body *'))
          .filter((el) => el.scrollWidth > el.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowX))
          .map((el) => el.outerHTML.slice(0, 80))
      )
      expect(scrollers, `horizontal scrollers at ${width}`).toEqual([])
    }
  })
})

test.describe('every page at 375, 768 and 1280', () => {
  test.describe.configure({ timeout: 240_000 })
  test('signed out pages: no overflow, 44 px targets on phones, no serious axe issues', async ({ page }, info) => {
    const w = watchErrors(page)
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      for (const url of ['/', '/library', '/library/classic-novel', '/login', '/signup', '/no-such-page']) {
        await page.goto(url)
        await expect(page.locator('h1').first()).toBeVisible()
        await assertNoOverflow(page)
        if (width === 375) await assertTapTargets(page)
        if (width !== 768 && info.project.name === 'desktop') await assertAxe(page, `${url} @${width}`)
      }
    }
    w.allow(/^404 GET \/no-such-page$/)
    await w.assertClean()
  })

  test('signed in pages: no overflow, 44 px targets on phones, no serious axe issues', async ({ page }, info) => {
    const w = watchErrors(page)
    // Onboarding steps, checked before the account finishes onboarding
    const user = uniqueUser(info, 'pages')
    await page.goto('/signup')
    await page.getByLabel('Full Name').fill(user.name)
    await page.getByLabel('Email').fill(user.email)
    await page.getByLabel('Password', { exact: true }).fill(user.password)
    await page.getByLabel('Confirm Password').fill(user.password)
    await page.getByRole('button', { name: 'Create Account' }).click()
    await page.waitForURL(/\/onboarding/)
    for (const next of ['Skip for now', 'Continue', null] as const) {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 })
        await assertNoOverflow(page)
        if (width === 375) await assertTapTargets(page)
      }
      if (info.project.name === 'desktop') await assertAxe(page, `onboarding before ${next}`)
      if (next) await page.getByRole('button', { name: next, exact: true }).click()
    }
    await page.getByRole('button', { name: 'Complete Setup' }).click()
    await page.waitForURL(/\/dashboard/)

    // A template and a project so the manage page and filled dashboard exist
    await page.goto('/template-builder')
    await page.getByLabel('Template Name').fill(`Pages Tpl ${Date.now().toString(36)}`)
    await page.getByLabel('Description').fill('Layout check')
    await page.getByRole('button', { name: 'Continue to Design' }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.getByRole('button', { name: 'Create Template' }).click()
    await page.waitForURL(/\/template\/.+\/edit/)
    const manageUrl = new URL(page.url()).pathname

    const pages: Array<[string, (p: Page) => Promise<void>]> = [
      ['/dashboard', async (p) => void (await expect(p.getByRole('heading', { name: 'Dashboard' })).toBeVisible())],
      ['/dashboard#templates', async (p) => {
        await p.getByRole('tab', { name: /My Templates/ }).click()
        await expect(p.getByTestId('creator-stats')).toBeVisible()
      }],
      ['/library', async (p) => void (await expect(p.getByRole('heading', { name: 'Template library' })).toBeVisible())],
      ['/template-builder', async (p) => void (await expect(p.getByRole('heading', { name: 'Create Template' })).toBeVisible())],
      [manageUrl, async (p) => void (await expect(p.getByRole('heading', { name: 'Publish Settings' })).toBeVisible())],
      ['/editor?template=cookbook', async (p) => void (await expect(p.getByPlaceholder('Enter book title')).toBeVisible())],
    ]
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      for (const [url, ready] of pages) {
        await page.goto(url)
        await ready(page)
        await assertNoOverflow(page)
        if (width === 375) await assertTapTargets(page)
        if (width !== 768 && info.project.name === 'desktop') await assertAxe(page, `${url} @${width}`)
      }
    }
    // Editor views on phones: layout tab and the compiled preview
    await page.setViewportSize({ width: 375, height: 812 })
    await page.getByRole('tab', { name: 'Layout' }).click()
    await assertNoOverflow(page)
    await page.getByRole('button', { name: 'Save & Compile' }).click()
    await expect(page.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('#ebook-preview-frame')).toBeVisible({ timeout: 20_000 })
    await assertNoOverflow(page)
    // The 6.5 in page is scaled to fit the phone, not clipped
    const box = await page.locator('#ebook-preview-frame').boundingBox()
    expect(box!.width).toBeLessThanOrEqual(375)
    await w.assertClean()
  })
})
