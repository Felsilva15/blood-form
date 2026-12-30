import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { pickPoint } from './fixture-picks'
import { extrusion } from './fixtures.ts'
import { openProject } from './open-project.ts'

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
const accept = (page: Page) => btn(page, 'Accept').click()
// The viewport replaces SVG guides on redraw. Resolve and measure in one browser task.
const center = (page: Page, selector: string) =>
  page.evaluate((query) => {
    const b = document.querySelector(query)!.getBoundingClientRect()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }, selector)

async function lookAt(page: Page, view: string) {
  await page.locator('#cube [data-view=' + view + ']').click()
  await expect(page.locator('#view-name')).toHaveText(view)
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
  await expect(page.locator('#tree .row')).toHaveCount(2)
  await expect(page.locator('.datum')).toHaveCount(0)
})
async function drawProfile(page: Page) {
  await btn(page, 'Center rectangle').click()
  await expect(page.locator('.face-center')).toBeVisible()
  const { x, y } = await center(page, '.face-center')
  await page.mouse.click(x, y)
  await page.mouse.click(x + 80, y + 46)
  await field(page, 'Width').fill('20')
  await field(page, 'Length').fill('10')
  await accept(page)
}
test('select a top face, sketch on it, pocket inward, edit the depth and sketch on its floor', async ({
  page,
}) => {
  await lookAt(page, 'Top')
  const { x, y } = await center(page, '#scene')
  await page.mouse.click(x + 65, y + 36)
  await expect(page.locator('#message')).toContainText('Top face')
  await btn(page, 'Sketch').click()
  await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
  await drawProfile(page)
  expect((await saved(page))[2]).toMatchObject({
    sketch: true,
    reference: 2,
    face: 1,
    width: 20,
    length: 10,
    x: 0,
    y: 0,
  })
  await expect(page.locator('[data-region="2"]')).toHaveClass(/picked/)
  await btn(page, 'Pocket').click()
  await expect(page.locator('#tools .active')).toHaveText('Pocket')
  await expect(page.locator('#status')).toContainText('Pocket · Preview')
  await expect(field(page, 'Depth')).toHaveValue('5.00')
  await expect(page.locator('#details')).toContainText('161.56 cm³')
  await btn(page, 'Reverse').click()
  await expect(btn(page, 'Accept')).toBeDisabled()
  await btn(page, 'Forward').click()
  await accept(page)
  await btn(page, 'Pocket 1').dblclick()
  await field(page, 'Depth').fill('8')
  await accept(page)
  await page.reload()
  await expect(page.locator('#details')).toContainText('160.96 cm³')
  await lookAt(page, 'Top')
  await page.mouse.click(x, y)
  await btn(page, 'Sketch').click()
  await expect(page.locator('#properties')).toContainText('Pocket 1 · Floor')
  await page.keyboard.press('Escape')
  expect(await saved(page)).toHaveLength(4)
})

test('Pocket on a side face starts a sketch and carries the local frame into the cut', async ({ page }) => {
  await lookAt(page, 'Right')
  const { x, y } = await center(page, '#scene')
  await page.mouse.click(x + 40, y + 24, { button: 'right' })
  await page.locator('#menu [data-choice=pocket]').click()
  await expect(page.locator('#properties')).toContainText('Side face')
  await drawProfile(page)
  await expect(page.locator('#properties')).toContainText('Pocket 1')
  await accept(page)
  const fs = await saved(page)
  expect(fs[2].face).toBeGreaterThan(10)
  expect(fs[3]).toMatchObject({ profile: 3, cut: true, reverse: false, depth: 5 })
  await expect(page.locator('#details')).toContainText('161.56 cm³')
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('#details')).toContainText('162.56 cm³')
  await page.locator('header [data-act=redo]').click()
  await expect(page.locator('#details')).toContainText('161.56 cm³')
})

test('choosing the support after starting Sketch allows a through pocket and profile edits', async ({
  page,
}) => {
  await btn(page, 'Sketch').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  const { x, y } = await center(page, '#scene')
  await page.mouse.click(x + 65, y + 36)
  await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
  await drawProfile(page)
  await btn(page, 'Pocket').click()
  await btn(page, 'Through all').click()
  await accept(page)
  await expect(page.locator('#details')).toContainText('152.4 cm³')
  await btn(page, 'Sketch 2').dblclick()
  await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
  await field(page, 'Width').fill('30')
  await accept(page)
  await expect(page.locator('#details')).toContainText('147.32 cm³')
  expect((await saved(page))[2]).toMatchObject({ reference: 2, face: 1, width: 30 })
})

test('a second finish picks a newly created chamfer boundary and survives reload', async ({ page }) => {
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await btn(page, 'Chamfer').click()
  await field(page, 'Distance').fill('5')
  await accept(page)
  await lookAt(page, 'Top')
  const { x, y } = await center(page, '#scene')
  const w = (await page.locator('#scene').boundingBox())!.width
  // On this fitted 80 x 40 block the chamfer starts 5 mm inside the near side.
  const position = y - 7 + (0.72 * w * 15) / 80
  await page.mouse.move(x, position)
  await expect(page.locator('.hover-edge')).toHaveAttribute('data-edge', /^[4-9]\d\d$/)
  await page.mouse.click(x, position)
  await btn(page, 'Fillet').click()
  await expect(page.locator('.finish-edges')).toContainText('Chamfer 1 · Boundary')
  await field(page, 'Radius').fill('0.5')
  await accept(page)
  await page.reload()
  await btn(page, 'Fillet 1').dblclick()
  await expect(page.locator('.finish-edges')).toContainText('Chamfer 1 · Boundary')
  await expect(field(page, 'Radius')).toHaveValue('0.5')
})

test('drill a hole and chamfer the selected upper rim', async ({ page }) => {
  await lookAt(page, 'Top')
  const { x, y } = await center(page, '#scene')
  const scale = (0.72 * (await page.locator('#scene').boundingBox())!.width) / 80
  await btn(page, 'Hole').click()
  await page.mouse.click(x + 10 * scale, y - 7)
  await accept(page)
  await lookAt(page, 'Top')
  await page.mouse.move(x + 14 * scale, y - 7)
  await expect(page.locator('.hover-edge')).toHaveAttribute('data-edge', '301')
  await page.mouse.click(x + 14 * scale, y - 7)
  await btn(page, 'Chamfer').click()
  await expect(page.locator('.finish-edges')).toContainText('Hole 3 · Top rim')
  await accept(page)
  expect((await saved(page))[3]).toMatchObject({ reference: 3, edge: 301, dress: 2 })
})

test('select and fillet the opening of a pocket', async ({ page }) => {
  await lookAt(page, 'Top')
  const { x, y } = await center(page, '#scene')
  const scale = (0.72 * (await page.locator('#scene').boundingBox())!.width) / 80
  await page.mouse.click(x - 85, y - 55)
  await btn(page, 'Pocket').click()
  await drawProfile(page)
  await accept(page)
  await lookAt(page, 'Top')
  await page.mouse.move(x, y - 7 - 5 * scale)
  await expect(page.locator('.hover-edge')).toHaveAttribute('data-edge', '1')
  await page.mouse.click(x, y - 7 - 5 * scale)
  await btn(page, 'Fillet').click()
  await expect(page.locator('.finish-edges')).toContainText('Pocket 1 · Top edge 1')
  await accept(page)
  expect((await saved(page))[4]).toMatchObject({ reference: 4, edge: 1, dress: 1 })
})

test('the exposed end of a fillet accepts a chamfer', async ({ page }) => {
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await btn(page, 'Fillet').click()
  await field(page, 'Radius').fill('6')
  await accept(page)
  await lookAt(page, 'Right')
  const { x, y } = await center(page, '#scene')
  const scale = (0.63 * (await page.locator('#scene').boundingBox())!.height) / 50.8
  const inset = 6 * (1 - Math.SQRT1_2)
  const px = x - (20 - inset) * scale
  const py = y - 7 - (25.4 - inset) * scale
  await page.mouse.move(px, py)
  await expect(page.locator('.hover-edge')).toHaveAttribute('data-edge', '404')
  await page.mouse.click(px, py)
  await btn(page, 'Chamfer').click()
  await expect(page.locator('.finish-edges')).toContainText('Fillet 1 · Boundary')
  await accept(page)
  expect((await saved(page))[3]).toMatchObject({ reference: 3, edge: 404, dress: 2 })
})
