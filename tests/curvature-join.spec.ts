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
test('G2 preview adapts both handles and survives extrusion, reload, downgrade, and undo offline', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Rib', extrusion_unit: 'mm', features: [layout, lower] })
  await button(page, 'Lower').click()
  await search(page, 'Bézier spline')
  await page.locator('[data-key=spline_end]').fill('-2')
  await search(page, 'Match curvature at start')
  await expect(page.locator('#properties')).toContainText('Curvature matched')
  await expect(page.locator('#properties')).toContainText('Set by curvature')
  await expect(page.locator('[data-key=spline_end]')).toHaveCount(0)
  await search(page, 'Degrees of freedom')
  await expect(page.locator('dialog')).toContainText('Independent equations10 / 10')
  await button(page, 'Done').click()
  await search(page, 'Spline end slope')
  await page.getByLabel('Slope in degrees').fill('0')
  await button(page, 'Apply').click()
  await expect(button(page, 'Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('conflict')
  await search(page, 'Spline end slope')
  await page.getByLabel('Slope in degrees').fill('')
  await button(page, 'Apply').click()
  await button(page, 'Accept').click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('3')
  await button(page, 'Accept').click()
  const original = await page.locator('#details').innerText()
  await page.reload()
  await button(page, 'Bézier spline 1').dblclick()
  await expect(page.locator('#properties')).toContainText('Curvature matched')
  await search(page, 'Remove curvature match at start')
  await expect(page.locator('#properties')).toContainText('Tangent to curve')
  await expect(page.locator('[data-key=spline_end]')).toHaveValue('-2.00')
  await button(page, 'Accept').click()
  await expect.poll(() => page.locator('#details').innerText()).not.toBe(original)
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page))[2]).toMatchObject({ curve_tangent: 1, curve_curvature: 1 })
  await button(page, 'Bézier spline 1').dblclick()
  await search(page, 'Remove curve tangent at start')
  await expect(page.locator('[data-key=spline_start]')).toBeVisible()
  await expect(page.locator('[data-key=spline_end]')).toBeVisible()
})
test('a circular curvature match checks the true radii and flags redundancy', async ({ page }) => {
  const tall = { ...layout, length: 32, path: layout.path.map((p) => ({ ...p, y: p.y ? 32 : 0 })) }
  await openProject(page, { ...empty(), name: 'Circular', features: [tall, lower, right] })
  await button(page, 'Right arc').dblclick()
  await search(page, 'Curve tangent at start')
  await search(page, 'Match curvature at start')
  await expect(page.locator('#properties')).toContainText('Curvature matched')
  await search(page, 'Degrees of freedom')
  await expect(page.locator('dialog')).toContainText('Redundant · #6 Edge 2 · Match curvature at start')
  await button(page, 'Done').click()
  await button(page, 'Accept').click()
  expect((await saved(page))[2]).toMatchObject({ curve_tangent: 1, curve_curvature: 1 })
})
