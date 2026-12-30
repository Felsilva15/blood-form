import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const search = async (page: Page, text: string) => {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(text)
  await page.getByLabel('Search tools').press('Enter')
}
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
const layout = feature({
  name: 'Pinned',
  sketch: true,
  shape: 4,
  width: 24,
  length: 18,
  path: [
    { x: 0, y: 0 },
    { x: 24, y: 0 },
    { x: 24, y: 18 },
    { x: 0, y: 18 },
  ],
  constraints: [0, 1, 2, 3].map((a) => ({ kind: 5, a })),
})
const lower = feature({
  name: 'Lower',
  shape: 4,
  sketch: true,
  sketch_op: 5,
  guide_edge: 1,
  reference: 1,
  arc_height: -4,
})
const right = feature({
  name: 'Right arc',
  shape: 4,
  sketch: true,
  sketch_op: 5,
  guide_edge: 2,
  reference: 2,
  arc_height: -1,
})
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
test('a new cubic follows an adjacent arc, flags contradictory slope, extrudes and survives undo', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Splice', extrusion_unit: 'mm', features: [layout, lower] })
  await button(page, 'Lower').click()
  await search(page, 'Bézier spline')
  await page.locator('[data-key=spline_end]').fill('-2')
  await search(page, 'Curve tangent at start')
  await expect(page.locator('#properties')).toContainText('Tangent to curve')
  await expect(page.locator('[data-key=spline_start]')).toHaveCount(0)
  await search(page, 'Spline start slope')
  await page.getByLabel('Slope in degrees').fill('-30')
  await button(page, 'Apply').click()
  await expect(button(page, 'Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('conflict')
  await search(page, 'Spline start slope')
  await page.getByLabel('Slope in degrees').fill('')
  await button(page, 'Apply').click()
  await expect(button(page, 'Accept')).toBeEnabled()
  await search(page, 'Degrees of freedom')
  await expect(page.locator('dialog')).toContainText('Independent equations9 / 9')
  await button(page, 'Done').click()
  await button(page, 'Accept').click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('4')
  await button(page, 'Accept').click()
  const initial = await page.locator('#details').innerText()
  await page.reload()
  await button(page, 'Bézier spline 1').dblclick()
  await expect(page.locator('#properties')).toContainText('Tangent to curve')
  await search(page, 'Remove curve tangent at start')
  await expect(page.locator('[data-key=spline_start]')).toBeVisible()
  await page.locator('[data-key=spline_start]').fill('-1')
  await button(page, 'Accept').click()
  await expect.poll(() => page.locator('#details').innerText()).not.toBe(initial)
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page))[2]).toMatchObject({ curve_tangent: 1, guide_edge: 2, sketch_op: 6 })
})
test('arc joins use the existing inspector and expose redundant prescribed data', async ({ page }) => {
  await openProject(page, { ...empty(), name: 'Pair', features: [layout, lower, right] })
  await button(page, 'Right arc').dblclick()
  await search(page, 'Curve tangent at start')
  await expect(page.locator('#properties')).toContainText('Curve tangency')
  await page.locator('[data-key=radius]').fill('11.25')
  await search(page, 'Degrees of freedom')
  await expect(page.locator('dialog')).toContainText('Redundant · #6 Edge 2 · Curve tangent at start')
  await button(page, 'Done').click()
  await button(page, 'Accept').click()
  await page.reload()
  await button(page, 'Right arc').dblclick()
  await page.locator('[data-key=radius]').fill('12')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.locator('[data-key=radius]').fill('0')
  await button(page, 'Accept').click()
  expect((await saved(page))[2]).toMatchObject({ curve_tangent: 1, radius: 0, arc_height: -1 })
})
