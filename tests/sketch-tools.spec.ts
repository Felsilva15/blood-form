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

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Contour test',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Contour',
        sketch: true,
        shape: 4,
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
  await button(page, 'Contour').click()
})

test('a linked offset previews, rejects collapse and replays source changes through extrusion', async ({
  page,
}) => {
  const offset = page.getByRole('spinbutton', { name: 'Offset', exact: true })
  const accept = button(page, 'Accept')
  const volume = page.locator('#details')
  await search(page, 'Offset sketch')
  await offset.fill('-5')
  await expect(page.locator('#error')).toContainText('offset')
  await expect(accept).toBeDisabled()
  await offset.fill('2')
  await accept.click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('5')
  await accept.click()
  await expect(volume).toContainText('1.68 cm³')
  await page.reload()
  await button(page, 'Contour').dblclick()
  await page.getByLabel('Width', { exact: true }).fill('26')
  await expect(volume).toContainText('2.1 cm³')
  await accept.click()
  await button(page, 'Offset sketch 1').dblclick()
  await offset.fill('-1')
  await expect(volume).toContainText('0.96 cm³')
  await accept.click()
  await page.reload()
  await expect(volume).toContainText('0.96 cm³')
  expect(await saved(page)).toMatchObject([
    { width: 26, sketch_op: 0 },
    { sketch_op: 1, sketch_offset: -1, reference: 1, path: [] },
    { profile: 2 },
  ])
})

test('mirror previews the chosen edge, persists and cancels as one history edit', async ({ page }) => {
  await search(page, 'Mirror sketch')
  const guide = page.getByLabel('Mirror edge', { exact: true })
  await guide.selectOption('4')
  await expect(page.locator('[data-region="1"]')).toBeVisible()
  await button(page, 'Cancel (Esc)').click()
  await expect(button(page, 'Mirror sketch 1')).toHaveCount(0)
  await search(page, 'Mirror sketch')
  await guide.selectOption('2')
  await button(page, 'Accept').click()
  await page.reload()
  await button(page, 'Mirror sketch 1').dblclick()
  await expect(guide).toHaveValue('2')
  await button(page, 'Accept').click()
  expect(await saved(page)).toMatchObject([
    { sketch_op: 0 },
    { sketch_op: 2, guide_edge: 2, reference: 1, path: [] },
  ])
})

test('projection rejects an edge-on plane and updates the linked extrusion after reopening', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Projected pads',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Outline',
        shape: 4,
        sketch: true,
        width: 20,
        length: 15,
        path: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 15 },
          { x: 0, y: 15 },
        ],
      }),
      feature({ name: 'Tilt', datum: 5, dir_x: 3, dir_z: 4 }),
    ],
  })
  const target = page.getByLabel('Projection plane', { exact: true })
  const accept = button(page, 'Accept')
  const details = page.locator('#details')
  await button(page, 'Outline').click()
  await search(page, 'Project sketch')
  await expect(target).toHaveValue('2')
  await accept.click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('4')
  await accept.click()
  await expect(details).toContainText('0.96 cm³')
  await page.reload()
  await button(page, 'Project sketch 1').dblclick()
  await target.selectOption('-1')
  await expect(page.locator('#error')).toContainText('edge-on')
  await expect(accept).toBeDisabled()
  await expect(details).toContainText('0.96 cm³')
  await target.selectOption('0')
  await accept.click()
  await expect(details).toContainText('1.2 cm³')
  await page.locator('header [data-act=undo]').click()
  await expect(details).toContainText('0.96 cm³')
  expect((await saved(page))[2]).toMatchObject({ reference: 1, reference_b: 2, sketch_op: 3 })
})
