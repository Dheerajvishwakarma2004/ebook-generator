import { test, expect, type Page } from '@playwright/test'
import { watchErrors, shot, uniqueUser, signUpAndOnboard, logOutFromDashboard, assertNoOverflow } from './helpers'

async function createTemplateViaBuilder(page: Page, name: string) {
  await page.goto('/template-builder')
  await page.getByPlaceholder('e.g., Professional Novel Template').fill(name)
  await page.getByPlaceholder('Describe your template...').fill('Created by the e2e suite')
  await page.getByRole('button', { name: 'Continue to Design' }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Create Template' }).click()
  await page.waitForURL(/\/template\/.+\/edit/)
  return page.url().match(/\/template\/([^/]+)\/edit/)![1]
}

test('onboarding, builder, publish, project from template, editor, autosave, reload, compile', async ({ page, request }, info) => {
  const w = watchErrors(page)
  const user = uniqueUser(info, 'maker')
  const tplName = `E2E Template ${Date.now().toString(36)}`

  // Onboarding gate then dashboard
  await signUpAndOnboard(page, user)
  await expect(page.getByRole('heading', { name: 'Start your first book' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Choose a template' })).toBeVisible()
  await shot(page, info, 'dashboard')

  // Template builder -> edit page -> publish
  const templateId = await createTemplateViaBuilder(page, tplName)
  await expect(page.getByRole('heading', { name: tplName })).toBeVisible()
  await expect(page.getByText('Draft').first()).toBeVisible()
  await page.getByPlaceholder('Add tag...').fill('e2e')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await shot(page, info, 'template-edit')
  await page.getByRole('button', { name: 'Publish Template' }).click()
  await expect(page.getByText('Your template is live in the library.')).toBeVisible()
  await assertNoOverflow(page)

  // Appears in the library for signed-in users
  await page.goto('/library')
  await page.getByLabel('Search templates').fill(tplName)
  await expect(page.getByText(tplName).first()).toBeVisible()
  await page.goto(`/library/${templateId}`)
  await expect(page.getByRole('heading', { name: tplName })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Manage your template' })).toBeVisible()

  // Create project from the template
  await page.getByRole('button', { name: 'Use this template' }).click()
  await page.waitForURL(/\/editor\?project=/)
  const editorUrl = page.url()
  const title = `Book ${Date.now().toString(36)}`
  await page.getByPlaceholder('Enter book title').fill(title)
  await page.getByPlaceholder('Enter author name').fill('E2E Author')
  await page.getByRole('button', { name: 'Add chapter' }).click()
  const titles = page.getByPlaceholder('Chapter title')
  const bodies = page.getByPlaceholder('Write your chapter content here...')
  const n = await titles.count()
  await titles.nth(n - 1).fill('E2E chapter')
  await bodies.nth(n - 1).fill('First paragraph.\n\n- item one\n- item two')
  await expect(page.getByTestId('autosave-indicator')).toBeVisible()
  await expect(page.getByTestId('autosave-indicator')).toContainText(/save/i)
  await shot(page, info, 'editor')
  await assertNoOverflow(page)

  // Save & compile, preview rendered
  await page.getByRole('button', { name: 'Save & Compile' }).click()
  await expect(page.locator('#ebook-preview-frame')).toBeVisible({ timeout: 20_000 })
  const frame = page.frameLocator('#ebook-preview-frame')
  await expect(frame.locator('body')).toContainText(title, { timeout: 20_000 })
  await expect(frame.locator('body')).toContainText('E2E chapter')
  await shot(page, info, 'editor-preview')

  // Reload persistence
  await page.goto(editorUrl)
  await expect(page.getByPlaceholder('Enter book title')).toHaveValue(title)
  await expect(page.getByPlaceholder('Chapter title').last()).toHaveValue('E2E chapter')
  await expect(page.getByPlaceholder('Write your chapter content here...').last()).toHaveValue(/item two/)

  // Dashboard lists project and template
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await page.getByRole('tab', { name: /My Templates/ }).click()
  await expect(page.getByText(tplName)).toBeVisible()
  await expect(page.getByText('Published').first()).toBeVisible()
  await shot(page, info, 'dashboard-filled')

  // Compile route output (direct request, validation + html)
  const res = await request.post('/api/compile-ebook', {
    data: { title: 'Direct', author: 'API', chapters: [{ id: 'c1', title: 'One', content: 'Hello <b>world</b>' }] },
  })
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  expect(body.html).toContain('Direct')
  expect(body.html).not.toContain('<b>world</b>')
  const bad = await request.post('/api/compile-ebook', { data: { title: '' } })
  expect(bad.status()).toBe(400)

  await logOutFromDashboard(page)
  await w.assertClean()
})

test('session survives a reload and no backend switch is shown', async ({ page }, info) => {
  const w = watchErrors(page)
  const user = uniqueUser(info, 'switch')
  await signUpAndOnboard(page, user)
  await expect(page.getByTestId('backend-switcher')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(`Welcome, ${user.name}`)).toBeVisible()
  await w.assertClean()
})

test('suggestions flow between two users', async ({ browser }, info) => {
  const creatorCtx = await browser.newContext({ viewport: info.project.use.viewport })
  const otherCtx = await browser.newContext({ viewport: info.project.use.viewport })
  const creator = await creatorCtx.newPage()
  const other = await otherCtx.newPage()
  const wc = watchErrors(creator)
  const wo = watchErrors(other)
  const tplName = `Suggest Me ${Date.now().toString(36)}`
  const cu = uniqueUser(info, 'creator')
  const ou = uniqueUser(info, 'suggester')

  await signUpAndOnboard(creator, cu)
  const templateId = await createTemplateViaBuilder(creator, tplName)
  await creator.getByRole('button', { name: 'Publish Template' }).click()
  await expect(creator.getByText('Your template is live in the library.')).toBeVisible()

  await signUpAndOnboard(other, ou)
  await other.goto(`/library/${templateId}`)
  await expect(other.getByRole('heading', { name: tplName })).toBeVisible()
  // Not the creator: no manage link, suggestion form shown
  await expect(other.getByRole('link', { name: 'Manage your template' })).toHaveCount(0)
  await other.getByPlaceholder('Title').fill('Better name')
  await other.getByPlaceholder('What should change and why?').fill('The name could be clearer')
  await other.locator('summary', { hasText: 'Ready-to-apply changes' }).click()
  await other.getByPlaceholder('New name').fill('Renamed By Suggestion')
  await other.getByRole('button', { name: 'Send suggestion' }).click()
  await expect(other.getByText('Suggestion sent.')).toBeVisible()
  await expect(other.getByText('Better name')).toBeVisible()
  await shot(other, info, 'suggestion-sent')

  // The non-owner cannot reach the edit page
  await other.goto(`/template/${templateId}/edit`)
  await other.waitForURL((u) => !u.pathname.endsWith('/edit'))

  // Creator sees and approves it
  await creator.goto(`/template/${templateId}/edit`)
  await expect(creator.getByText('Suggestions (1 pending)')).toBeVisible()
  await expect(creator.getByText('Better name')).toBeVisible()
  await shot(creator, info, 'suggestion-pending')
  await creator.getByRole('button', { name: /Approve/ }).click()
  await expect(creator.getByText('Suggestion approved and applied.')).toBeVisible()
  await expect(creator.getByRole('heading', { name: 'Renamed By Suggestion' })).toBeVisible()

  // Suggester sees the new status
  await other.goto(`/library/${templateId}`)
  await expect(other.getByRole('heading', { name: 'Renamed By Suggestion' })).toBeVisible()
  await expect(other.getByText('approved', { exact: true })).toBeVisible()

  await wc.assertClean()
  await wo.assertClean()
  await creatorCtx.close()
  await otherCtx.close()
})
