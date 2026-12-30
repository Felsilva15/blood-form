import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Linked corners',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Outline',
        shape: 4,
        sketch: true,
        width: 20,
        length: 10,
        path: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 10 },
          { x: 0, y: 10 },
        ],
      }),
    ],
  })
  await button(page, 'Outline').click()
})

test('a linked trim previews, rejects short edges, reloads and follows the source extrusion', async ({
  page,
}) => {
  const accept = button(page, 'Accept')
  const field = (name: string) => page.getByLabel(name, { exact: true })
  await choose(page, 'Trim corner')
  await field('Incoming edge').selectOption('4')
  await field('Incoming distance').fill('10')
  await expect(page.locator('#error')).toContainText('corner')
  await expect(accept).toBeDisabled()
  expect(await saved(page)).toHaveLength(1)
  await field('Incoming distance').fill('4')
  await field('Outgoing distance').fill('3')
  await accept.click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('5')
  await accept.click()
  await expect(page.locator('#details')).toContainText('0.97 cm³')
  await page.reload()
  await button(page, 'Trim corner 1').dblclick()
  await expect(field('Incoming edge')).toHaveValue('4')
  await field('Outgoing distance').fill('5')
  await expect(page.locator('#details')).toContainText('0.95 cm³')
  await accept.click()
  await button(page, 'Outline').dblclick()
  await field('Width').fill('30')
  await accept.click()
  await expect(page.locator('#details')).toContainText('1.45 cm³')
  expect(await saved(page)).toMatchObject([
    { width: 30 },
    { sketch_op: 7, reference: 1, guide_edge: 4, trim_in: 4, trim_out: 5, path: [] },
    { profile: 2 },
  ])
})

test('extension rejects parallel neighbors, selects the new flat and updates edge numbering through a chain', async ({
  page,
}) => {
  await choose(page, 'Extend corner')
  await expect(page.locator('#error')).toContainText('corner')
  await expect(button(page, 'Accept')).toBeDisabled()
  await button(page, 'Cancel (Esc)').click()
  await choose(page, 'Trim corner')
  await page.getByLabel('Incoming edge').selectOption('2')
  await button(page, 'Accept').click()
  await choose(page, 'Extend corner')
  const flat = page.getByLabel('Remove edge', { exact: true })
  await expect(flat.locator('option')).toHaveCount(5)
  await expect(flat).toHaveValue('3')
  await flat.selectOption('1')
  await expect(button(page, 'Accept')).toBeDisabled()
  await flat.selectOption('3')
  await button(page, 'Accept').click()
  await choose(page, 'Mirror sketch')
  await expect(page.getByLabel('Mirror edge').locator('option')).toHaveCount(4)
  await button(page, 'Cancel (Esc)').click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('5')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('1 cm³')
  await page.reload()
  expect(await saved(page)).toMatchObject([
    {},
    { sketch_op: 7, reference: 1 },
    { sketch_op: 8, guide_edge: 3, reference: 2, path: [] },
    { profile: 3 },
  ])
})
