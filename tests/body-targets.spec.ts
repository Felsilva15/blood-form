import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))

async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
  await expect(dialog(page)).toBeVisible()
}
async function targets(page: Page, index: number) {
  await search(page, 'Body targets')
  await dialog(page).getByLabel('Source').selectOption(String(index))
}
async function apply(page: Page) {
  await dialog(page).getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(dialog(page)).toBeHidden()
}

test('offline two-body edit, retarget, undo, reorder and reopen preserve the linked sketch and separate volumes', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const doc = {
    ...empty(),
    name: 'Focused bodies',
    features: [
      feature({ name: 'Outline', sketch: true, width: 40, length: 20 }),
      feature({ name: 'Tool', sketch: true, width: 8, length: 4 }),
    ],
  }
  await openProject(page, doc)
  await targets(page, 0)
  await apply(page)
  await targets(page, 0)
  await dialog(page).getByRole('button', { name: 'Apply' }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('separate')
  expect((await stored(page)).features).toHaveLength(3)
  await dialog(page).getByLabel('Start offset').fill('10')
  await apply(page)
  await targets(page, 1)
  await dialog(page).getByLabel('Operation').selectOption('through')
  await dialog(page).getByLabel('Target body').selectOption('2')
  await apply(page)
  const rows = (await stored(page)).features
  expect(rows[2]).toMatchObject({ body_id: 1, profile: 1 })
  expect(rows[3]).toMatchObject({ body_id: 2, profile: 1 })
  expect(rows[4]).toMatchObject({ target_body: 2, profile: 2, through: true, cut: true })
  await targets(page, 4)
  await expect(dialog(page).locator('.stat b')).toHaveText(['4,800.0000 mm³', '4,608.0000 mm³'])
  await dialog(page).getByLabel('Target body').selectOption('1')
  await apply(page)
  await targets(page, 4)
  await expect(dialog(page).locator('.stat b')).toHaveText(['4,608.0000 mm³', '4,800.0000 mm³'])
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await page.locator('[data-act=undo]').click()
  expect((await stored(page)).features).toEqual(rows)
  await page.locator('[data-act=redo]').click()
  expect((await stored(page)).features[4].target_body).toBe(1)
  await page.locator('[data-act=undo]').click()
  await search(page, 'Part configurations')
  await page.getByLabel('Configuration name').fill('Thin')
  await button(page, 'Save configuration').click()
  await expect(dialog(page)).toBeHidden()
  await button(page, 'Extrude 3').dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('8')
  await button(page, 'Accept').click()
  await search(page, 'Move features')
  const steps = dialog(page).locator('select[data-key=step]')
  for (let i = 0; i < 5; i++) await steps.nth(i).selectOption(i === 2 ? '3' : '')
  await dialog(page).getByLabel('Place after').selectOption('5')
  await dialog(page).getByRole('button', { name: 'Move', exact: true }).click()
  await expect(dialog(page)).toBeHidden()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const exported = readProject(await readFile(await file.path(), 'utf8'))
  expect(exported.features).toEqual((await stored(page)).features)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  const reopened = (await stored(page)).features
  expect(reopened[2]).toMatchObject({ body_id: 2, profile: 1 })
  expect(reopened[3]).toMatchObject({ target_body: 2, profile: 2 })
  expect(reopened[4]).toMatchObject({ body_id: 1, profile: 1, depth: 8 })
  await targets(page, 3)
  await expect(dialog(page).getByLabel('Target body')).toHaveValue('2')
  await expect(dialog(page).locator('.stat b')).toHaveText(['4,608.0000 mm³', '6,400.0000 mm³'])
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await openProject(page, { ...exported, name: 'Saved tooling plates' })
  await search(page, 'Part configurations')
  await button(page, 'Apply Thin').click()
  await targets(page, 3)
  await expect(dialog(page).getByLabel('Target body')).toHaveValue('2')
  await expect(dialog(page).locator('.stat b')).toHaveText(['4,608.0000 mm³', '4,800.0000 mm³'])
})

test('a duplicate gets a new body ID and leaves the existing target intact', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const doc = {
    ...empty(),
    name: 'Duplicate body',
    features: [
      feature({ name: 'Stock', body_id: 15, width: 40, length: 20, depth: 6 }),
      feature({ name: 'Cut', target_body: 15, width: 8, length: 4, through: true, cut: true }),
    ],
  }
  await openProject(page, doc)
  await page.getByTitle('Actions for Stock').click({ force: true })
  await page.locator('#menu').getByRole('button', { name: 'Duplicate', exact: true }).click()
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByText('Position', { exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Center X', exact: true }).fill('60')
  await button(page, 'Accept').click()
  const rows = (await stored(page)).features
  expect(rows[1].target_body).toBe(15)
  expect(rows[2]).toMatchObject({ name: 'Stock copy', body_id: 1, x: 60 })
  await targets(page, 2)
  await expect(dialog(page).locator('.stat b')).toHaveText(['4,608.0000 mm³', '4,800.0000 mm³'])
})
