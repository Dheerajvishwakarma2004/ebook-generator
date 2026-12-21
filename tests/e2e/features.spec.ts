// One test per feature group in docs/FEATURE_LIST.md (IDs in the titles). Runs on the
// built-in backend that playwright.config.ts builds and starts.
import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { readZip } from '../../lib/ebook/zip'
import { watchErrors, uniqueUser, signUpAndOnboard, logOutFromDashboard, shot, answerConfirm, exportItem, openExportMenu, type TestUser } from './helpers'

const DB_PATH = process.env.E2E_DB_PATH || '/tmp/e2e.db'

/** Server-controlled change for tests only (premium is granted by the site team). */
function makePremium(email: string) {
  const db = new DatabaseSync(DB_PATH)
  try {
    db.prepare("UPDATE users SET account_type = 'premium' WHERE email = ?").run(email.toLowerCase())
  } finally {
    db.close()
  }
}

async function openEditorFromHome(page: Page) {
  await page.goto('/')
  // Home template cards are links straight into the editor
  await page.getByRole('link', { name: /Classic Novel/ }).first().click()
  await page.waitForURL(/\/editor\?template=/)
  await expect(page.getByPlaceholder('Enter book title')).toBeVisible()
}

async function createBuilderTemplate(page: Page, name: string) {
  await page.goto('/template-builder')
  await page.getByPlaceholder('e.g., Professional Novel Template').fill(name)
  await page.getByPlaceholder('Describe your template...').fill('Made by the feature suite')
  await page.getByRole('button', { name: 'Continue to Design' }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Create Template' }).click()
  await page.waitForURL(/\/template\/.+\/edit/)
  return page.url().match(/\/template\/([^/]+)\/edit/)![1]
}

test('F-AUTH-04 protected routes redirect signed-out users', async ({ page }) => {
  const w = watchErrors(page)
  for (const [from, to] of [
    ['/dashboard', /\/login/],
    ['/editor?template=classic-novel', /\/login\?redirect=/],
    ['/template-builder', /\/login\?redirect=%2Ftemplate-builder|\/login\?redirect=\/template-builder/],
    ['/template/abcdefghij1234567890/edit', /\/login\?redirect=/],
    ['/onboarding', /\/signup/],
  ] as const) {
    await page.goto(from)
    await page.waitForURL(to)
  }
  // After signing in the user lands where they wanted to go
  const user = uniqueUser(test.info(), 'redirect')
  await signUpAndOnboard(page, user)
  await logOutFromDashboard(page)
  await page.goto('/template-builder')
  await page.waitForURL(/\/login/)
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('Enter your password').fill(user.password)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await page.waitForURL(/\/template-builder/)
  await w.assertClean()
})

test('F-EDIT-01..07 write, reorder, delete chapters, layout, autosave and reload', async ({ page }, info) => {
  const w = watchErrors(page)
  await signUpAndOnboard(page, uniqueUser(info, 'writer'))
  await openEditorFromHome(page)
  await expect(page.getByTestId('autosave-indicator')).toContainText('Auto-saves after your first edit')

  await page.getByPlaceholder('Enter book title').fill('Reorder Book')
  await page.getByPlaceholder('Enter author name').fill('Ada Writer')
  await expect(page.getByTestId('autosave-indicator')).toContainText('Unsaved changes')
  const cards = page.getByTestId('chapter-card')
  const before = await cards.count()
  await page.getByRole('button', { name: 'Add chapter' }).click()
  await expect(cards).toHaveCount(before + 1)
  const last = before + 1
  await page.getByLabel(`Chapter ${last} title`).fill('Moved Chapter')
  await page.getByLabel(`Chapter ${last} content`).fill('Paragraph with **bold** text.\n\n## A section\n\n- item')
  // Move it to the top
  for (let i = last; i > 1; i--) await page.getByRole('button', { name: `Move chapter ${i} up` }).click()
  await expect(page.getByLabel('Chapter 1 title')).toHaveValue('Moved Chapter')
  await expect(page.getByRole('button', { name: 'Move chapter 1 up' })).toBeDisabled()
  // Deleting a chapter with text asks first; cancel keeps it, confirm removes it
  await page.getByRole('button', { name: 'Remove chapter 2' }).click()
  await answerConfirm(page, 'Cancel')
  await expect(cards).toHaveCount(before + 1)
  await page.getByRole('button', { name: 'Remove chapter 2' }).click()
  await answerConfirm(page, 'Delete chapter')
  await expect(cards).toHaveCount(before)

  // Layout tab: move the title with the keyboard and hide the subtitle
  await page.getByRole('tab', { name: 'Layout' }).click()
  const handle = page.getByRole('slider', { name: 'Title position', exact: true })
  await handle.focus()
  await page.keyboard.press('Shift+ArrowUp')
  await page.keyboard.press('Shift+ArrowUp')
  await expect(handle).toHaveAttribute('aria-valuetext', '50 percent across, 30 percent down')
  await page.getByRole('group', { name: 'Cover subtitle' }).getByLabel('Hide on cover').check()
  await page.getByRole('tab', { name: 'Content' }).click()

  // Autosave when the tab is hidden: creates the project and updates the URL
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByTestId('autosave-indicator')).toContainText('Saved at', { timeout: 15_000 })
  await expect(page).toHaveURL(/\/editor\?project=/)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })

  // Reload: content, order and layout are kept
  await page.reload()
  await expect(page.getByPlaceholder('Enter book title')).toHaveValue('Reorder Book')
  await expect(page.getByLabel('Chapter 1 title')).toHaveValue('Moved Chapter')
  await expect(cards).toHaveCount(before)
  await page.getByRole('tab', { name: 'Layout' }).click()
  await expect(page.getByRole('group', { name: 'Cover subtitle' }).getByLabel('Hide on cover')).toBeChecked()

  // Preview reflects the order and formatting
  await page.getByRole('button', { name: 'Save & Compile' }).click()
  const frame = page.frameLocator('#ebook-preview-frame')
  await expect(frame.locator('.chapter-page').first()).toContainText('Moved Chapter', { timeout: 20_000 })
  await expect(frame.locator('.chapter-page').first().locator('strong')).toHaveText('bold')
  await expect(frame.locator('.chapter-page').first().locator('h3')).toHaveText('A section')
  await expect(frame.locator('.cover .subtitle')).toBeHidden()
  await w.assertClean()
})

test('F-EXP-01..04 export EPUB, HTML and a print-ready PDF', async ({ page, browser }, info) => {
  const w = watchErrors(page)
  await signUpAndOnboard(page, uniqueUser(info, 'export'))
  await openEditorFromHome(page)
  await page.getByPlaceholder('Enter book title').fill('Export Test Book')
  // A long chapter must flow across several printed pages
  const long = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}. ${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(4)}`).join('\n\n')
  await page.getByLabel('Chapter 1 content').fill(`${long}\n\nTHE-END-MARKER`)

  // EPUB
  const [epub] = await Promise.all([page.waitForEvent('download'), exportItem(page, 'Download EPUB')])
  expect(epub.suggestedFilename()).toBe('export-test-book.epub')
  const epubPath = info.outputPath('book.epub')
  await epub.saveAs(epubPath)
  const entries = readZip(fs.readFileSync(epubPath))
  expect(entries[0].name).toBe('mimetype')
  expect(entries[0].method).toBe(0)
  const names = entries.map((e) => e.name)
  expect(names).toEqual(expect.arrayContaining(['META-INF/container.xml', 'OEBPS/content.opf', 'OEBPS/nav.xhtml', 'OEBPS/chapter-1.xhtml']))
  const opf = entries.find((e) => e.name === 'OEBPS/content.opf')!.data.toString()
  expect(opf).toContain('<dc:title>Export Test Book</dc:title>')
  expect(entries.find((e) => e.name === 'OEBPS/chapter-1.xhtml')!.data.toString()).toContain('THE-END-MARKER')
  await expect(page.getByText('Downloaded export-test-book.epub.')).toBeVisible()

  // HTML
  const [html] = await Promise.all([page.waitForEvent('download'), exportItem(page, 'Download HTML')])
  expect(html.suggestedFilename()).toBe('export-test-book.html')
  const htmlPath = info.outputPath('book.html')
  await html.saveAs(htmlPath)
  const htmlText = fs.readFileSync(htmlPath, 'utf8')
  expect(htmlText).toContain('<title>Export Test Book</title>')
  expect(htmlText).toContain('THE-END-MARKER')

  // PDF: print is disabled until compiled, then the print CSS produces 6x9in pages
  await openExportMenu(page)
  await expect(page.getByRole('menuitem', { name: 'Print or save as PDF' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Save & Compile' }).click()
  await expect(page.frameLocator('#ebook-preview-frame').locator('body')).toContainText('THE-END-MARKER', { timeout: 20_000 })
  await openExportMenu(page)
  await expect(page.getByRole('menuitem', { name: 'Print or save as PDF' })).toBeEnabled()
  await page.keyboard.press('Escape')
  const printCtx = await browser.newContext()
  const printPage = await printCtx.newPage()
  await printPage.setContent(htmlText, { waitUntil: 'load' })
  const pdf = await printPage.pdf({ preferCSSPageSize: true })
  await printCtx.close()
  const pdfText = pdf.toString('latin1')
  expect(pdfText.startsWith('%PDF-')).toBe(true)
  const pages = (pdfText.match(/\/Type\s*\/Page[^s]/g) || []).length
  // cover + copyright + contents + several pages for the long chapter (more than the old one-page clip)
  expect(pages).toBeGreaterThanOrEqual(6)
  // 6 x 9 in = 432 x 648 pt
  expect(pdfText).toMatch(/\/MediaBox\s*\[\s*0 0 432 648\s*\]/)
  await shot(page, info, 'editor-exported')
  await w.assertClean()
})

test('F-DASH-01..05 dashboard lists, opens, renames, duplicates and deletes projects', async ({ page }, info) => {
  const w = watchErrors(page)
  await signUpAndOnboard(page, uniqueUser(info, 'dash'))
  await openEditorFromHome(page)
  await page.getByPlaceholder('Enter book title').fill('Dashboard Book')
  await page.getByRole('button', { name: 'Save & Compile' }).click()
  await expect(page).toHaveURL(/\/editor\?project=/, { timeout: 15_000 })

  await page.goto('/dashboard')
  const card = page.getByTestId('project-card').filter({ hasText: 'Dashboard Book' })
  await expect(card).toBeVisible()
  await expect(page.getByRole('tab', { name: /My Projects \(1\)/ })).toHaveAttribute('aria-selected', 'true')

  // Rename
  await card.getByRole('button', { name: 'Rename Dashboard Book' }).click()
  await page.getByLabel('New title').fill('Renamed Book')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Renamed Book' })).toBeVisible()

  // Duplicate
  await page.getByRole('button', { name: 'Duplicate Renamed Book' }).click()
  await expect(page.getByRole('heading', { name: 'Renamed Book (copy)' })).toBeVisible()
  await expect(page.getByTestId('project-card')).toHaveCount(2)

  // Both survive a reload, open loads the right project
  await page.reload()
  await expect(page.getByTestId('project-card')).toHaveCount(2)
  await page.getByRole('link', { name: 'Open Renamed Book (copy)' }).click()
  await expect(page.getByPlaceholder('Enter book title')).toHaveValue('Renamed Book (copy)')

  // Delete (with confirmation)
  await page.goto('/dashboard')
  await page.getByRole('button', { name: 'Delete Renamed Book (copy)' }).click()
  await answerConfirm(page, 'Delete')
  await expect(page.getByTestId('project-card')).toHaveCount(1)
  await page.reload()
  await expect(page.getByTestId('project-card')).toHaveCount(1)
  await w.assertClean()
})

test('F-PAY-01 payouts are disabled with the future-release message everywhere', async ({ page }, info) => {
  const w = watchErrors(page)
  const user = uniqueUser(info, 'payout')
  // Onboarding shows it on the creator option
  await page.goto('/signup')
  await page.getByPlaceholder('John Doe').fill(user.name)
  await page.getByPlaceholder('you@example.com').fill(user.email)
  await page.getByPlaceholder('Min. 6 characters').fill(user.password)
  await page.getByPlaceholder('Re-enter your password').fill(user.password)
  await page.getByRole('button', { name: 'Create Account' }).click()
  await page.waitForURL(/\/onboarding/)
  await expect(page.getByText('Payouts: available in a future release').first()).toBeVisible()
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(page.getByTestId('payouts-future')).toHaveText('Payouts: available in a future release')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Complete Setup' }).click()
  await page.waitForURL(/\/dashboard/)

  // Dashboard creator stats: badge plus a disabled withdraw control
  await page.getByRole('tab', { name: /My Templates/ }).click()
  const notice = page.getByTestId('payouts-notice')
  await expect(notice).toContainText('Payouts: available in a future release')
  await expect(notice.getByRole('button', { name: 'Withdraw earnings' })).toBeDisabled()
  await expect(page.getByTestId('creator-stats')).toContainText('0 published templates')

  // Template publish sidebar, before and after publishing
  await createBuilderTemplate(page, `Payout Tpl ${Date.now().toString(36)}`)
  await expect(page.getByTestId('payouts-notice')).toContainText('Payouts: available in a future release')
  await expect(page.getByTestId('payouts-notice')).toContainText('30% revenue share')
  await page.getByRole('button', { name: 'Publish Template' }).click()
  await expect(page.getByText('Your template is live in the library.')).toBeVisible()
  await expect(page.getByTestId('payouts-notice')).toContainText('Payouts: available in a future release')
  // No money amounts are shown anywhere
  await page.goto('/dashboard')
  await page.getByRole('tab', { name: /My Templates/ }).click()
  await expect(page.getByTestId('creator-stats')).toContainText('1 published template')
  await expect(page.locator('body')).not.toContainText(/\$\s?\d/)
  await w.assertClean()
})

test('F-TPL-02 LaTeX template: create, publish and use', async ({ page }, info) => {
  const w = watchErrors(page)
  await signUpAndOnboard(page, uniqueUser(info, 'latex'))
  const name = `LaTeX Tpl ${Date.now().toString(36)}`
  await page.goto('/template-builder')
  await page.getByRole('button', { name: 'LaTeX code' }).click()
  await page.getByPlaceholder('e.g., Professional Novel Template').fill(name)
  await page.getByPlaceholder('Describe your template...').fill('From LaTeX')
  await page.getByRole('button', { name: 'Continue to LaTeX' }).click()
  await expect(page.getByText(/Preview \(2 chapters\)/)).toBeVisible()
  // Back returns to the info step (it used to show an empty page)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByPlaceholder('e.g., Professional Novel Template')).toHaveValue(name)
  await page.getByRole('button', { name: 'Continue to LaTeX' }).click()
  await page.getByRole('button', { name: 'Create Template' }).click()
  await page.waitForURL(/\/template\/.+\/edit/)
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await page.getByRole('button', { name: 'Publish Template' }).click()
  await expect(page.getByText('Your template is live in the library.')).toBeVisible()
  await page.getByRole('link', { name: 'View in library' }).click()
  await expect(page.getByText('LaTeX', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Use this template' }).click()
  await page.waitForURL(/\/editor\?project=/)
  await expect(page.getByPlaceholder('Enter book title')).toHaveValue('The Guide to Gardening')
  await w.assertClean()
})

test('F-TPL-03 premium document import creates a template (non-premium sees it locked)', async ({ page }, info) => {
  const w = watchErrors(page)
  const user = uniqueUser(info, 'premium')
  await signUpAndOnboard(page, user)
  await page.goto('/template-builder')
  await page.getByRole('button', { name: 'Import a document (premium)' }).click()
  await page.getByPlaceholder('e.g., Professional Novel Template').fill('Import Tpl')
  await page.getByPlaceholder('Describe your template...').fill('From markdown')
  await page.getByRole('button', { name: 'Continue to Design' }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByText('Premium feature')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create Template' })).toBeDisabled()

  makePremium(user.email)
  await page.reload()
  await page.getByRole('button', { name: 'Import a document (premium)' }).click()
  const name = `Import Tpl ${Date.now().toString(36)}`
  await page.getByPlaceholder('e.g., Professional Novel Template').fill(name)
  await page.getByPlaceholder('Describe your template...').fill('From markdown')
  await page.getByRole('button', { name: 'Continue to Design' }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'book.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Imported Title\n\nby Jane Doe\n\n## First Part\n\nHello.\n\n## Second Part\n\nWorld.\n'),
  })
  await expect(page.getByText(/Found \d+ chapters/)).toBeVisible()
  await expect(page.locator('#tb-title')).toHaveValue('Imported Title')
  await page.getByRole('button', { name: 'Create Template' }).click()
  await page.waitForURL(/\/template\/.+\/edit/)
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await w.assertClean()
})

test('F-LIB-01..05 library search by name and creator, filter, sort, detail and sign-in gate', async ({ browser }, info) => {
  const ctx = await browser.newContext({ viewport: info.project.use.viewport })
  const page = await ctx.newPage()
  const w = watchErrors(page)
  const creator: TestUser = { ...uniqueUser(info, 'libcreator'), name: `Zed Creator ${Date.now().toString(36)}` }
  await signUpAndOnboard(page, creator)
  const name = `Library Tpl ${Date.now().toString(36)}`
  const id = await createBuilderTemplate(page, name)
  await page.getByRole('button', { name: 'Publish Template' }).click()
  await expect(page.getByText('Your template is live in the library.')).toBeVisible()

  await page.goto('/library')
  await page.getByLabel('Search templates').fill(creator.name)
  await expect(page.getByText(name)).toBeVisible()
  await expect(page.getByText(`By ${creator.name}`)).toBeVisible()
  await page.getByLabel('Search templates').fill('zzzz-no-such-template')
  await expect(page.getByText('No templates match your search.')).toBeVisible()
  await page.getByLabel('Search templates').fill('')
  await page.getByLabel('Category').selectOption('General')
  await expect(page.getByText(name)).toBeVisible()
  await page.getByLabel('Sort by').selectOption('name')
  await page.getByLabel('Sort by').selectOption('newest')
  await page.getByText(name).first().click()
  await page.waitForURL(new RegExp(`/library/${id}`))
  await expect(page.getByText(`by ${creator.name}`)).toBeVisible()
  await page.goto('/dashboard')
  await logOutFromDashboard(page)

  // Signed out: built-in templates only, community detail asks to sign in
  await page.goto('/library')
  await expect(page.getByText('Showing built-in templates.')).toBeVisible()
  await page.goto(`/library/${id}`)
  await expect(page.getByText('Sign in to view community templates.')).toBeVisible()
  await page.goto('/library/classic-novel')
  await expect(page.getByRole('button', { name: 'Sign in to use' })).toBeVisible()
  w.allow(/40[14] GET \/api\/backend\/templates\//)
  await w.assertClean()
  await ctx.close()
})

test('F-SUG-03 creator rejects a suggestion and the template stays unchanged', async ({ browser }, info) => {
  const creatorCtx = await browser.newContext({ viewport: info.project.use.viewport })
  const otherCtx = await browser.newContext({ viewport: info.project.use.viewport })
  const creator = await creatorCtx.newPage()
  const other = await otherCtx.newPage()
  const wc = watchErrors(creator)
  const wo = watchErrors(other)
  await signUpAndOnboard(creator, uniqueUser(info, 'rejcreator'))
  const name = `Reject Tpl ${Date.now().toString(36)}`
  const id = await createBuilderTemplate(creator, name)
  await creator.getByRole('button', { name: 'Publish Template' }).click()
  await expect(creator.getByText('Your template is live in the library.')).toBeVisible()

  await signUpAndOnboard(other, uniqueUser(info, 'rejother'))
  await other.goto(`/library/${id}`)
  await other.getByPlaceholder('Title').fill('Rename please')
  await other.getByPlaceholder('What should change and why?').fill('Different name')
  await other.locator('summary', { hasText: 'Ready-to-apply changes' }).click()
  await other.getByPlaceholder('New name').fill('Should Not Apply')
  await other.getByRole('button', { name: 'Send suggestion' }).click()
  await expect(other.getByText('Suggestion sent.')).toBeVisible()

  // Dashboard badge shows the pending suggestion
  await creator.goto('/dashboard')
  await creator.getByRole('tab', { name: /My Templates/ }).click()
  await expect(creator.getByText('1 suggestion')).toBeVisible()
  await creator.goto(`/template/${id}/edit`)
  await creator.getByRole('button', { name: 'Reject' }).click()
  await expect(creator.getByText('Suggestion rejected.')).toBeVisible()
  await expect(creator.getByRole('heading', { name })).toBeVisible()
  await other.reload()
  await expect(other.getByText('rejected', { exact: true })).toBeVisible()
  await expect(other.getByRole('heading', { name })).toBeVisible()
  await wc.assertClean()
  await wo.assertClean()
  await creatorCtx.close()
  await otherCtx.close()
})

test('F-TPL-05 creator unpublishes and deletes a template', async ({ page }, info) => {
  const w = watchErrors(page)
  await signUpAndOnboard(page, uniqueUser(info, 'deltpl'))
  const name = `Delete Tpl ${Date.now().toString(36)}`
  await createBuilderTemplate(page, name)
  await page.getByRole('button', { name: 'Publish Template' }).click()
  await expect(page.getByRole('button', { name: 'Delete template' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Unpublish' }).click()
  await expect(page.getByText('Template unpublished.')).toBeVisible()
  await page.getByRole('button', { name: 'Delete template' }).click()
  await answerConfirm(page, 'Delete')
  await page.waitForURL(/\/dashboard/)
  await page.getByRole('tab', { name: /My Templates/ }).click()
  await expect(page.getByText(name)).toHaveCount(0)
  await w.assertClean()
})

test('F-SEC-01 security headers are sent and the preview runs no scripts', async ({ page, request }, info) => {
  const res = await request.get('/')
  const h = res.headers()
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(h['x-content-type-options']).toBe('nosniff')
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin')
  expect(h['x-frame-options']).toBe('DENY')
  expect(h['x-powered-by']).toBeUndefined()

  const w = watchErrors(page)
  await signUpAndOnboard(page, uniqueUser(info, 'xss'))
  await openEditorFromHome(page)
  await page.getByPlaceholder('Enter book title').fill('<img src=x onerror="window.__xss=1">')
  await page.getByLabel('Chapter 1 content').fill('<script>window.__xss=2</script>')
  await page.getByRole('button', { name: 'Save & Compile' }).click()
  await expect(page.locator('#ebook-preview-frame')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('#ebook-preview-frame')).toHaveAttribute('sandbox', 'allow-same-origin allow-modals')
  await expect(page.frameLocator('#ebook-preview-frame').locator('body')).toContainText('<script>window.__xss=2</script>')
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  await w.assertClean()
})
