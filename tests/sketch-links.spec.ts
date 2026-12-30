import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const search = async (page: Page, name: string) => {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)

const target = feature({
  name: 'Locator outline',
  sketch: true,
  shape: 4,
  width: 20,
  length: 12,
  path: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 12 },
    { x: 12, y: 10 },
    { x: 0, y: 12 },
  ],
  constraints: [0, 1, 2, 4].map((a) => ({ kind: 5, a })),
})
const source = feature({
  name: 'Right guide',
  sketch: true,
  shape: 4,
  support: 2,
  z: 4,
  width: 14,
  length: 6,
  path: [
    { x: 0, y: 0 },
    { x: 14, y: 0 },
    { x: 14, y: 6 },
    { x: 0, y: 6 },
  ],
})
const gauge = feature({ name: 'Gauge', sketch: true, shape: 1, width: 10 })

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Locator',
    extrusion_unit: 'mm',
    features: [target, source, gauge],
  })
})
test('two sketch links drive the same point through preview, extrusion, save, reopen and source edits', async ({
  page,
}) => {
  const accept = button(page, 'Accept')
  const area = page.locator('#details')
  const targetCorner = page.getByLabel('Target vertex', { exact: true })
  const relation = page.getByLabel('Link relation', { exact: true })
  await button(page, 'Locator outline').click()
  await search(page, 'Link sketch geometry')
  await expect(accept).toBeDisabled()
  await targetCorner.selectOption('4')
  await relation.selectOption('3')
  await expect(accept).toBeEnabled()
  await page.getByLabel('Source edge', { exact: true }).selectOption('2')
  await expect(accept).toBeDisabled()
  await page.getByLabel('Source edge', { exact: true }).selectOption('1')
  await accept.click()
  await button(page, 'Sketch link 1').click()
  await search(page, 'Link sketch geometry')
  await page.getByLabel('Source sketch', { exact: true }).selectOption('3')
  await expect(relation).toHaveValue('4')
  await targetCorner.selectOption('4')
  await expect(accept).toBeDisabled()
  await relation.selectOption('5')
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Degrees of freedom')
  await page.getByLabel('Search tools').press('Enter')
  await expect(page.locator('dialog')).toContainText('Independent equations10 / 10')
  await button(page, 'Done').click()
  await accept.click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('6')
  await accept.click()
  await expect(area).toContainText('1.26 cm³')
  await page.reload()
  await button(page, 'Gauge').dblclick()
  await page.locator('#properties [data-key=width]').fill('7')
  await expect(accept).toBeDisabled()
  await page.locator('#properties [data-key=width]').fill('12')
  await expect(accept).toBeEnabled()
  await accept.click()
  await expect(area).toContainText('1.35 cm³')
  await page.locator('header [data-act=undo]').click()
  await expect(area).toContainText('1.26 cm³')
  await page.reload()
  const rows = await saved(page)
  expect(rows[3]).toMatchObject({
    reference: 1,
    reference_b: 2,
    guide_edge: 4,
    link_edge: 1,
    sketch_link: 3,
    sketch_op: 15,
    path: [],
  })
  expect(rows[4]).toMatchObject({
    reference: 4,
    reference_b: 3,
    guide_edge: 4,
    sketch_link: 5,
    sketch_op: 15,
    path: [],
  })
  await button(page, 'Sketch link 2').dblclick()
  await expect(relation).toHaveValue('5')
  await expect(targetCorner).toHaveValue('4')
  await expect(page.getByLabel('Source sketch', { exact: true })).toHaveValue('3')
  await page.getByLabel('Source sketch', { exact: true }).selectOption('2')
  await expect(relation).toHaveValue('1')
  await expect(page.getByLabel('Source vertex', { exact: true })).toHaveValue('1')
  await button(page, 'Cancel (Esc)').click()
  await expect(area).toContainText('1.26 cm³')
})
