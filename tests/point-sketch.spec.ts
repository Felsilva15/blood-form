import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const choose = (page: Page, key: string) => page.getByLabel('Point ' + key, { exact: true })
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
async function start(page: Page, name: string) {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Fixture points',
    extrusion_unit: 'mm',
    features: [
      feature({ datum: 3, name: 'Origin A', x: 1, y: 2, z: 3 }),
      feature({ datum: 3, name: 'End B', x: 7, y: 2, z: 3 }),
      feature({ datum: 3, name: 'Rise C', x: 1, y: 2, z: 11 }),
      feature({ datum: 3, name: 'End D', x: 13, y: 18, z: 3 }),
    ],
  })
  await button(page, 'Search commands').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
async function extrude(page: Page) {
  await expect(page.locator('[data-region="4"]')).toHaveCount(1)
  await button(page, 'Accept').click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('4')
  await button(page, 'Accept').click()
}
async function exportSketch(page: Page, name: string) {
  await button(page, name).click({ button: 'right' })
  const download = page.waitForEvent('download')
  await page.locator('#menu').getByRole('button', { name: 'Export DXF' }).click()
  return readFile(await (await download).path(), 'utf8')
}

test('circle through vertical points previews, validates and extrudes with an editable DXF source', async ({
  page,
}) => {
  await start(page, 'Three-point circle')
  await expect(choose(page, 'A')).toHaveValue('1')
  await expect(choose(page, 'B')).toHaveValue('2')
  await expect(choose(page, 'C')).toHaveValue('3')
  await choose(page, 'A').selectOption('2')
  await expect(button(page, 'Accept')).toBeDisabled()
  await choose(page, 'A').selectOption('1')
  await expect(button(page, 'Accept')).toBeEnabled()
  await extrude(page)
  await expect(page.locator('#details')).toContainText('0.31 cm³')
  await page.reload()
  expect(await exportSketch(page, 'Three-point circle 1')).toContain('AcDbCircle\n10\n3.0\n20\n4.0\n40\n5.0')
  await button(page, 'Three-point circle 1').dblclick()
  await choose(page, 'C').selectOption('4')
  await button(page, 'Accept').click()
  expect((await saved(page))[4]).toMatchObject({
    sketch_op: 10,
    reference: 1,
    reference_b: 2,
    reference_c: 4,
    path: [],
  })
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page))[4].reference_c).toBe(3)
})

test('the slot inspector checks coplanarity, saves width and follows end center changes', async ({
  page,
}) => {
  await start(page, 'Two-point slot')
  const width = page.getByRole('spinbutton', { name: 'Slot width', exact: true })
  await choose(page, 'B').selectOption('3')
  await expect(button(page, 'Accept')).toBeDisabled()
  await choose(page, 'B').selectOption('4')
  await width.fill('0')
  await expect(button(page, 'Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('0.01 mm')
  await width.fill('6')
  await expect(button(page, 'Accept')).toBeEnabled()
  await extrude(page)
  await expect(page.locator('#details')).toContainText('0.59 cm³')
  await page.reload()
  expect((await exportSketch(page, 'Two-point slot 1')).match(/\n42\n/g)?.length).toBe(4)
  await button(page, 'Two-point slot 1').dblclick()
  await expect(width).toHaveValue('6.00')
  await choose(page, 'B').selectOption('2')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('0.26 cm³')
  expect((await saved(page))[4]).toMatchObject({
    sketch_op: 11,
    reference: 1,
    reference_b: 2,
    length: 6,
    path: [],
  })
})

test('midpoint rectangle repairs a flat diagonal, extrudes and reopens the two links', async ({ page }) => {
  await start(page, 'Midpoint rectangle')
  const accept = button(page, 'Accept')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('0.01 mm')
  await expect(choose(page, 'C')).toHaveCount(0)
  await choose(page, 'B').selectOption('3')
  await expect(accept).toBeDisabled()
  await choose(page, 'B').selectOption('4')
  await expect(accept).toBeEnabled()
  await extrude(page)
  await expect(page.locator('#details')).toContainText('0.77 cm³')
  await page.reload()
  const dxf = await exportSketch(page, 'Midpoint rectangle 1')
  expect(dxf).toContain('90\n4\n70\n1\n10\n12.0\n20\n16.0')
  await button(page, 'Midpoint rectangle 1').dblclick()
  await expect(choose(page, 'A')).toHaveValue('1')
  await expect(choose(page, 'B')).toHaveValue('4')
  await choose(page, 'A').selectOption('2')
  await accept.click()
  await expect(page.locator('#details')).toContainText('0.38 cm³')
  expect((await saved(page))[4]).toMatchObject({
    sketch_op: 12,
    shape: 0,
    reference: 2,
    reference_b: 4,
    reference_c: 0,
  })
})

test('three-point rectangle changes support when its third point changes and restores on undo', async ({
  page,
}) => {
  await start(page, 'Three-point rectangle')
  const accept = button(page, 'Accept')
  await choose(page, 'C').selectOption('2')
  await expect(accept).toBeDisabled()
  await choose(page, 'C').selectOption('3')
  await expect(accept).toBeEnabled()
  await extrude(page)
  await expect(page.locator('#details')).toContainText('0.19 cm³')
  await page.reload()
  const dxf = await exportSketch(page, 'Three-point rectangle 1')
  expect(dxf).toContain('90\n4\n70\n1\n10\n6.0\n20\n8.0')
  await button(page, 'Three-point rectangle 1').dblclick()
  await expect(choose(page, 'C')).toHaveValue('3')
  await choose(page, 'C').selectOption('4')
  await accept.click()
  await expect(page.locator('#details')).toContainText('0.38 cm³')
  expect((await saved(page))[4]).toMatchObject({
    sketch_op: 13,
    shape: 0,
    reference: 1,
    reference_b: 2,
    reference_c: 4,
  })
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page))[4].reference_c).toBe(3)
  await expect(page.locator('#details')).toContainText('0.19 cm³')
})
