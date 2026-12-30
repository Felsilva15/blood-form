import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { extrusion } from './fixtures.ts'
import { openProject, switchWorkspace, workspacePicker } from './open-project.ts'

const portable = pathToFileURL(resolve('dist/BloodForm.html')).href
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(portable)
  await expect(page.locator('#loading')).toBeHidden()
})

async function checkControls(page: Page) {
  const controls = 'button, textarea, select, input:not([type=file]), details, dialog, kbd, select option'
  const bypass = await page
    .locator(controls)
    .evaluateAll((nodes) =>
      nodes.filter((n) => !n.hasAttribute('data-bui')).map((n) => n.outerHTML.slice(0, 200)),
    )
  expect(bypass).toEqual([])
}

test('BloodUI controls drive the shell, editor, agent and workspaces offline', async ({ page }) => {
  expect(await page.locator('#bloodui-theme').textContent()).toContain('--input-bg')
  await expect(page.locator('html')).toHaveCSS('--input-bg', /rgb\(/)
  const active = workspacePicker(page).locator('span')
  await expect(active).toHaveText('Model')
  await checkControls(page)
  await expect(
    page.locator(
      'header [data-act=help], header [data-act=rename], header [data-act=agent], header [data-menu=preferences]',
    ),
  ).toHaveCount(0)
  const preferences = page.locator('footer [data-menu=preferences]')
  await preferences.click()
  await expect(page.locator('#menu').getByRole('button', { name: 'Light' })).toBeVisible()
  await checkControls(page)
  await page.keyboard.press('Escape')
  await expect(preferences).toBeFocused()
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('button', { name: 'Controls & shortcuts' }).click()
  await expect(page.locator('dialog [data-bui=dialog-title]')).toHaveText('Controls & shortcuts')
  await checkControls(page)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.locator('footer [data-act=agent]').click()
  await expect(page.locator('textarea[data-bui=textarea]')).toBeVisible()
  await checkControls(page)
  await page.locator('footer [data-act=agent]').click()
  await openProject(page, extrusion())
  await page.getByRole('button', { name: 'Extrude 1', exact: true }).dblclick()
  const depth = page.getByRole('spinbutton', { name: 'Depth' })
  await expect(depth).toHaveAttribute('data-bui', 'input')
  await expect(depth).toHaveValue('2.00')
  await expect(page.getByLabel('Units', { exact: true })).toHaveAttribute('data-bui', 'select')
  await depth.fill('0')
  await expect(page.locator('#error [data-bui=alert]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Accept' })).toBeDisabled()
  await depth.fill('1')
  await expect(page.locator('#details')).toContainText('81.28 cm³')
  await checkControls(page)
  await page.getByRole('button', { name: 'Accept' }).click()
  await switchWorkspace(page, 'Assemble')
  await checkControls(page)
})

test('BloodUI dropdowns flip at screen edges, skip disabled items and restore focus', async ({ page }) => {
  const trigger = page.locator('header [data-menu=file]')
  const menu = page.locator('#menu')
  await expect(page.locator('header [data-menu=export]')).toHaveCount(0)
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(menu.getByRole('button', { name: /example/i })).toHaveCount(0)
  const row = menu.locator('[data-choice=export]')
  const formats = page.locator('#export-options')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await expect(menu.locator('[data-choice=import-model]')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(row).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(formats).toBeVisible()
  await expect(formats.locator('[data-choice=step]')).toBeDisabled()
  await expect(formats.locator('[data-choice=stl]')).toBeDisabled()
  await expect(formats.locator('[data-choice=save]')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(row).toBeFocused()
  await row.hover()
  await expect(formats).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(formats).toBeHidden()
  await expect(row).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  const snap = page.locator('footer [data-menu=snap]')
  await snap.click()
  await page.keyboard.press('End')
  await expect(menu.locator('[data-bui=menu-item]').last()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(menu.locator('[data-bui=menu-item]').first()).toBeFocused()
  await checkControls(page)
  const box = (await menu.boundingBox())!
  expect(box.y + box.height).toBeLessThan((await snap.boundingBox())!.y)
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width - 12)
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(page.locator('#snap-label')).toContainText('off', { ignoreCase: true })
})

test('File expands Export inline on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.locator('header [data-menu=file]').click()
  const row = page.locator('#menu [data-choice=export]')
  await row.click()
  const formats = page.locator('#export-options')
  await expect(formats).toBeVisible()
  const box = (await formats.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(375)
  expect(box.y).toBeGreaterThan((await row.boundingBox())!.y)
  await row.click()
  await expect(formats).toBeHidden()
})

test('File appearance persists the theme, follows System and controls display options', async ({ page }) => {
  const root = page.locator('html')
  const preferences = page.locator('#appearance-options')
  const open = async () => {
    await page.getByRole('button', { name: 'File', exact: true }).click()
    await page.getByRole('button', { name: 'Appearance', exact: true }).click()
    await expect(preferences).toBeVisible()
  }
  await page.emulateMedia({ colorScheme: 'light' })
  await open()
  await checkControls(page)
  await preferences.getByRole('button', { name: 'Dark' }).click()
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  await expect(root).toHaveAttribute('data-pref', 'Dark')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await open()
  await preferences.getByRole('button', { name: 'Light' }).click()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(root).toHaveAttribute('data-theme', 'light')
  await open()
  await preferences.getByRole('button', { name: 'System' }).click()
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root).toHaveAttribute('data-theme', 'light')
  await open()
  await preferences.getByRole('button', { name: 'Grid', pressed: true }).click()
  await expect(page.locator('footer [data-act=grid]')).not.toHaveClass(/on/)
  await open()
  await preferences.getByRole('button', { name: 'Dimensions', pressed: true }).click()
  await open()
  await expect(preferences.getByRole('button', { name: 'Dimensions', pressed: false })).toBeVisible()
  await expect(preferences.getByRole('button', { name: 'Grid', pressed: false })).toBeVisible()
})

test('BloodUI notifications dismiss without changing the document', async ({ page }) => {
  await page.locator('[data-menu=file]').click()
  await page.locator('#menu [data-choice=clear-local]').click()
  await expect(page.locator('#toast [data-bui=toast]')).toContainText('No local document')
  await page.locator('#toast [data-act=dismiss-toast]').click()
  await expect(page.locator('#toast')).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('bloodform:document:1'))).toBeNull()
})
