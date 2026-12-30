import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const portable = pathToFileURL(resolve('dist/BloodForm.html')).href
const tabs = (page: Page) => page.locator('#project-tabs [role=tab]')
const history = (page: Page) => page.locator('#tree [data-act=feature]')

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(portable)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})

async function insert(page: Page, shape: 'Block' | 'Cylinder') {
  await page.locator('#tools [data-menu=solids]').click()
  await page.locator('#menu').getByText(shape, { exact: true }).click()
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(history(page)).toHaveText([shape + ' 1'])
  await expect(page.locator('#parts .count')).toHaveText('1')
}

test('Part Studios isolate undo history and restore both projects on reload', async ({ page }) => {
  const add = page.locator('footer [data-act=add-studio]')
  const name = page.locator('#doc-name')
  const first = page.locator('#project-tabs [data-act=project-tab0]')
  const second = page.locator('#project-tabs [data-act=project-tab1]')
  await add.click()
  await expect(tabs(page)).toHaveText(['Part Studio 1', 'Part Studio 2'])
  await expect(name).toHaveText('Part Studio 2')
  await expect(history(page)).toHaveCount(0)
  await insert(page, 'Cylinder')

  await first.click()
  await expect(name).toHaveText('Part Studio 1')
  await expect(history(page)).toHaveCount(0)
  await expect(page.locator('[data-act=undo]')).toBeDisabled()
  await insert(page, 'Block')
  await second.click()
  await expect(history(page)).toHaveText(['Cylinder 1'])
  await page.locator('[data-act=undo]').click()
  await expect(history(page)).toHaveCount(0)
  await expect(page.locator('#parts .count')).toHaveText('0')
  await first.click()
  await expect(history(page)).toHaveText(['Block 1'])
  await page.locator('#project-tabs [data-act=rename]').click()
  const input = page.getByRole('dialog').getByRole('textbox')
  await input.fill('Base plate')
  await input.press('Enter')
  await expect(tabs(page)).toHaveText(['Base plate', 'Part Studio 2'])
  await second.click()
  await expect(history(page)).toHaveCount(0)
  await page.locator('[data-act=redo]').click()
  await expect(history(page)).toHaveText(['Cylinder 1'])

  await page.reload()
  await expect(tabs(page)).toHaveText(['Base plate', 'Part Studio 2'])
  await expect(name).toHaveText('Part Studio 2')
  await expect(second).toHaveAttribute('aria-selected', 'true')
  await expect(history(page)).toHaveText(['Cylinder 1'])
  await first.click()
  await expect(name).toHaveText('Base plate')
  await expect(history(page)).toHaveText(['Block 1'])
})

test('cancel keeps a studio open and confirming close removes it across reload', async ({ page }) => {
  await page.locator('footer [data-act=add-studio]').click()
  await insert(page, 'Block')
  const close = page.locator('#project-tabs [data-act=close-project1]')
  const dialog = page.getByRole('dialog')
  await close.click()
  await dialog.locator('#cancel').click()
  await expect(dialog).toBeHidden()
  await expect(tabs(page)).toHaveCount(2)
  await expect(page.locator('#doc-name')).toHaveText('Part Studio 2')
  await expect(history(page)).toHaveText(['Block 1'])

  await close.click()
  await dialog.locator('#close-project').click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('#doc-name')).toHaveText('Part Studio 1')
  await expect(history(page)).toHaveCount(0)
  await page.reload()
  await expect(tabs(page)).toHaveText(['Part Studio 1'])
  await expect(page.locator('#project-tabs [data-act^=close-project]')).toHaveCount(0)
})

test('studios and assemblies keep their own cameras and stay visible when resized', async ({ page }) => {
  const add = page.locator('footer [data-act=add-studio]')
  await add.click()
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  await add.click()
  await add.click()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.locator('[data-act=home-new-assembly]').click()
  await expect(tabs(page)).toHaveText([
    'Part Studio 1',
    'Part Studio 2',
    'Part Studio 3',
    'Part Studio 4',
    'Assembly 1',
  ])
  await expect(page.locator('#tools [data-act=fasten]')).toBeVisible()
  await tabs(page).nth(1).click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  await tabs(page).nth(1).press('End')
  await expect(tabs(page).last()).toBeFocused()
  await expect(page.locator('#tools [data-act=fasten]')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(tabs(page).last()).toBeInViewport({ ratio: 1 })
  await expect(page.locator('#project-tabs [data-act^=close-project]')).toBeInViewport({ ratio: 1 })
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Assembly 1')
  await expect(page.locator('#tools [data-act=fasten]')).toBeVisible()
})

test('a stale window cannot overwrite more recent edits by switching project tabs', async ({ page }) => {
  await page.locator('[data-act=add-studio]').click()
  const key = 'bloodform:document:1'
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!)
    saved.name = 'More recent document'
    localStorage.setItem(key, JSON.stringify(saved))
  }, key)
  await tabs(page).first().click()
  await expect(page.locator('#toast')).toContainText('Another window')
  await expect(page.locator('#saved')).toBeHidden()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('More recent document')
})
