import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace, workspacePicker } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})

async function place(page: Page, x: number) {
  await button(page, 'Insert').click()
  await button(page, 'Part 1').click()
  await page.getByRole('spinbutton', { name: 'X offset' }).fill(String(x))
  await button(page, 'Accept').click()
}

test('a placed instance is ready to fix or mate directly from the Assemble ribbon', async ({ page }) => {
  await page.getByRole('tab', { name: 'Insert' }).click()
  await button(page, 'Block').click()
  await button(page, 'Accept').click()
  await switchWorkspace(page, 'Assemble')
  await place(page, 0)
  await button(page, 'Fix / Unfix').click()
  await expect(page.locator('#tree .row').first().locator('.fixed')).toBeVisible()

  await place(page, 125)
  await button(page, 'Fastened mate').click()
  await expect(page.getByLabel('Fasten to')).toHaveValue('1')
  await expect(page.getByRole('spinbutton', { name: 'X offset' })).toHaveValue('125.00')
  await button(page, 'Accept').click()
  await expect(page.locator('.mates button')).toHaveText('Fastened · 2 to 1')

  await button(page, 'Isolate').click()
  await expect(page.locator('#tree [data-act=visibility]')).toHaveCount(1)
  await button(page, 'Show all').click()
  await expect(page.locator('#tree [data-act=visibility]')).toHaveCount(0)
  await button(page, 'Remove').click()
  await expect(page.locator('#tree .row')).toHaveCount(1)
  await expect(page.locator('.mates button')).toHaveCount(0)
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('.mates button')).toHaveText('Fastened · 2 to 1')
})

test('project tabs restore the most recent Design mode even without a geometry edit', async ({ page }) => {
  await page.locator('footer [data-act=add-studio]').click()
  await switchWorkspace(page, 'Assemble')
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Part Studio 2')
  await expect(workspacePicker(page).locator('span')).toHaveText('Assemble')
  await page.getByRole('tab', { name: 'Part Studio 1' }).click()
  await expect(workspacePicker(page).locator('span')).toHaveText('Model')
  await page.getByRole('tab', { name: 'Part Studio 2' }).click()
  await switchWorkspace(page, 'Model')
  await page.reload()
  await expect(workspacePicker(page).locator('span')).toHaveText('Model')
})

test('Previous view uses the active project’s camera history after switching tabs', async ({ page }) => {
  const viewName = page.locator('#view-name')
  const choose = async (name: string) => {
    await page.locator('[data-menu=views]').click()
    await page.locator('#menu').getByRole('button', { name, exact: true }).click()
    await expect(viewName).toHaveText(name)
  }

  await switchWorkspace(page, 'Assemble')
  await choose('Right')
  await choose('Front')
  await page.locator('footer [data-act=add-studio]').click()
  await choose('Top')
  await page.getByRole('tab', { name: 'Part Studio 1' }).click()
  await expect(viewName).toHaveText('Front')
  await page.getByRole('tab', { name: 'View', exact: true }).click()
  await button(page, 'Previous').click()
  await expect(viewName).toHaveText('Right')
})
