import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 3000 })
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('select a triangle, fit all three edges, repair a duplicate and extrude the saved circle', async ({
  page,
}) => {
  const tri = feature({
    name: 'Triangle',
    sketch: true,
    shape: 4,
    width: 12,
    length: 9,
    x: 6,
    y: 4.5,
    path: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 0, y: 9 },
    ],
  })
  await openProject(page, { ...empty(), extrusion_unit: 'mm', name: 'Triangle fixture', features: [tri] })
  await button(page, 'Triangle').click()
  await choose(page, 'Three-tangent circle')
  const c = page.getByLabel('Edge C', { exact: true })
  const accept = button(page, 'Accept')
  await expect(c).toHaveValue('3')
  await c.selectOption('2')
  await expect(accept).toBeDisabled()
  await c.selectOption('3')
  await expect(accept).toBeEnabled()
  await accept.click()
  await button(page, 'Three-tangent circle 1').click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('4')
  await accept.click()
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  const doc = await saved(page)
  expect(doc.features[1]).toMatchObject({
    sketch_op: 17,
    reference: 1,
    reference_b: 1,
    reference_c: 1,
    guide_edge: 1,
    link_edge: 2,
    target_edge: 3,
  })
  expect(doc.features[2]).toMatchObject({ profile: 2, depth: 4 })
})

test('crossing open rails require a side choice, retain the radius and allow later edits', async ({
  page,
}) => {
  const x = feature({
    name: 'Rail A',
    datum: 39,
    rail: [
      { x: -20, y: 0, z: 0 },
      { x: 20, y: 0, z: 0 },
    ],
  })
  const y = feature({
    name: 'Rail B',
    datum: 39,
    rail: [
      { x: 0, y: -20, z: 0 },
      { x: 0, y: 20, z: 0 },
    ],
  })
  await openProject(page, { ...empty(), name: 'Cross fixture', features: [x, y] })
  await button(page, 'Rail A').click()
  await choose(page, 'Two-tangent circle')
  const accept = button(page, 'Accept')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('multiple circles')
  await page.getByLabel('Center sides').selectOption('3')
  await page.locator('[data-key=radius]').fill('6')
  await accept.click()
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  expect((await saved(page)).features[2]).toMatchObject({
    sketch_op: 16,
    reference: 1,
    reference_b: 2,
    radius: 6,
    sketch_link: 3,
  })
  await button(page, 'Two-tangent circle 1').dblclick()
  await expect(page.getByLabel('Center sides')).toHaveValue('3')
  await page.locator('[data-key=radius]').fill('4')
  await accept.click()
  expect((await saved(page)).features[2].radius).toEqual(4)
})
