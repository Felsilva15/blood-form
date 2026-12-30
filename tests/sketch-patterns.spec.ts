import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const context = async (page: Page, name: string, action: string) => {
  await button(page, name).click({ button: 'right' })
  await page.locator('#menu').getByRole('button', { name: action, exact: true }).click()
}
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Contact plate',
    extrusion_unit: 'mm',
    features: [feature({ sketch: true, name: 'Contact', width: 6, length: 4 })],
  })
  await button(page, 'Contact').click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Pattern sketch')
  await button(page, 'Pattern sketch').click()
})

test('grid previews all regions and a single extrusion follows each pattern and source edit', async ({
  page,
}) => {
  const loops = page.locator('[data-region="1"]')
  const accept = button(page, 'Accept')
  const details = page.locator('#details')
  await expect(loops).toHaveCount(2)
  await field(page, 'Columns').fill('3')
  await field(page, 'Rows').fill('2')
  await field(page, 'X spacing').fill('14')
  await field(page, 'Y spacing').fill('10')
  await expect(loops).toHaveCount(6)
  await field(page, 'Rows').fill('30')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('2–64')
  await expect(loops).toHaveCount(6)
  await field(page, 'Rows').fill('2')
  await accept.click()
  await button(page, 'Extrude').click()
  await expect(page.locator('#properties')).toContainText('6 regions')
  await field(page, 'Depth').fill('5')
  await accept.click()
  await expect(details).toContainText('0.72 cm³')
  await page.reload()
  await context(page, 'Sketch pattern 1', 'Show dependencies')
  await expect(page.locator('#inspect .link-row')).toHaveText(['Contact', 'Extrude 1'])
  await page.keyboard.press('Escape')
  await button(page, 'Sketch pattern 1').dblclick()
  await button(page, 'Circular').click()
  await field(page, 'Radius').fill('20')
  await accept.click()
  await expect(details).toContainText('0.48 cm³')
  await button(page, 'Contact').dblclick()
  await field(page, 'Width').fill('8')
  await accept.click()
  await expect(details).toContainText('0.64 cm³')
  await context(page, 'Contact', 'Hide')
  await expect(details).toContainText('0.64 cm³')
  await context(page, 'Contact', 'Suppress')
  await expect(details).toContainText('0 cm³')
  await page.locator('header [data-act=undo]').click()
  await expect(details).toContainText('0.64 cm³')
  expect(await saved(page)).toMatchObject([
    { width: 8, hidden: false },
    { sketch_op: 4, reference: 1, nx: 4, ny: 1, dx: 20, polar: true },
    { profile: 2, nx: 1, ny: 1, depth: 5 },
  ])
})

test('copying a patterned sketch preserves its source and exports every loop to DXF', async ({ page }) => {
  const accept = button(page, 'Accept')
  await button(page, 'Circular').click()
  await field(page, 'Count').fill('5')
  await accept.click()
  await context(page, 'Sketch pattern 1', 'Copy sketch')
  await field(page, 'Count').fill('7')
  await accept.click()
  await page.reload()
  await expect(page.locator('[data-region="1"]')).toHaveCount(5)
  await expect(page.locator('[data-region="2"]')).toHaveCount(7)
  const download = page.waitForEvent('download')
  await context(page, 'Sketch pattern 1 copy', 'Export DXF')
  const text = await readFile(await (await download).path(), 'utf8')
  expect(text.match(/LWPOLYLINE/g)).toHaveLength(7)
  expect(await saved(page)).toMatchObject([
    { width: 6 },
    { sketch_op: 4, reference: 1, nx: 5, polar: true },
    { sketch_op: 4, reference: 1, nx: 7, polar: true },
  ])
})
