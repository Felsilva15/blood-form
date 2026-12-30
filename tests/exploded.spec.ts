import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const instances = [
  { ...origin, angle_x: 30, fixed: true },
  { ...origin, parent: 1, z: 6 },
  { ...origin, parent: 2, z: 6 },
]
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
async function download(page: Page, name: string) {
  const ready = page.waitForEvent('download')
  await search(page, name)
  return readFile(await (await ready).path(), 'utf8')
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, {
    ...empty(),
    name: 'Spacer stack',
    start_in_assembly: true,
    features: [feature({ width: 28, length: 22, depth: 4 })],
    instances,
  })
})

test('temporary exploded preview changes the display, validates distance and restores selection, camera and reports', async ({
  page,
}) => {
  const bom = await download(page, 'Export BOM CSV')
  const placements = await download(page, 'Export instance placements CSV')
  await button(page, 'Part 1 <2>').click()
  await page.locator('[data-act=in]').first().click()
  const zoom = page.locator('#zoom-level')
  await expect(zoom).not.toHaveText('100%')
  const previousZoom = await zoom.innerText()
  const before = await saved(page)
  await search(page, 'Exploded view')
  await expect(page.locator('#status')).toContainText('Exploded view')
  await expect(zoom).toHaveText('100%')
  const field = page.getByRole('spinbutton', { name: 'Separation' })
  const direction = page.getByRole('combobox', { name: 'Direction' })
  await expect(direction).toHaveValue('0')
  await expect(field).toHaveValue('20')
  await expect(page.locator('#error')).toBeEmpty()
  await field.fill('-1')
  await expect(page.locator('#error')).toContainText('separation')
  await direction.selectOption('3')
  await expect(page.locator('#error')).toContainText('separation')
  await field.fill('0')
  await expect(page.locator('#error')).toBeEmpty()
  await page.locator('[data-act=in]').first().click()
  await expect(zoom).not.toHaveText('100%')
  await field.fill('30')
  await expect(zoom).toHaveText('100%')
  await expect(page.locator('#error')).toBeEmpty()
  await button(page, 'Transform').click()
  await expect(page.locator('#toast')).toContainText('cancel the current edit')
  await expect(page.locator('#properties')).toContainText('Exploded view')
  expect(await saved(page)).toEqual(before)
  await page.keyboard.press('Escape')
  await expect(page.locator('#properties')).toBeHidden()
  await expect(zoom).toHaveText(previousZoom)
  await expect(page.locator('#tree .row.chosen')).toContainText('Part 1 <2>')
  expect(await download(page, 'Export BOM CSV')).toEqual(bom)
  expect(await download(page, 'Export instance placements CSV')).toEqual(placements)
  expect(await saved(page)).toEqual(before)
  // Opening the project was the only edit, so Undo returns to the launch tab.
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})

test('restore and Esc both close without editing and Part Studio search omits the preview', async ({
  page,
}) => {
  await search(page, 'Exploded view')
  await page.getByLabel('Direction', { exact: true }).selectOption('1')
  await button(page, 'Restore assembly').click()
  await expect(page.locator('#properties')).toBeHidden()
  await search(page, 'Exploded view')
  await page.getByLabel('Separation', { exact: true }).fill('')
  await expect(page.locator('#error')).toContainText('separation')
  await page.keyboard.press('Escape')
  await expect(page.locator('#properties')).toBeHidden()
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, 'Exploded view')).toHaveCount(0)
})
