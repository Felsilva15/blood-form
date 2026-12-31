import { expect, test, type Locator, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { feature } from '../src/project.ts'
import { pickPoint } from './fixture-picks.ts'
import { extrusion } from './fixtures.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
const handle = (page: Page, key: string) => page.locator(`#guides .handle[data-dimension="${key}"]`)

// Follow the displayed shaft, including when the camera projects an edge at an angle.
// Take the initial coordinates once. Each preview replaces the SVG under the pointer.
async function aim(guide: Locator, grip: 'arrow' | 'value') {
  await expect(guide).toBeVisible()
  // Query and measure in one browser task. A queued preview may replace
  // the previous group between resolving a locator and reading its bounds.
  const { x, y, dx, dy } = await guide.evaluateAll(([g], grip) => {
    const box = g.querySelector(`[data-handle="${grip}"]`)!.getBoundingClientRect()
    const { a, b } = g.querySelector('path')!.getScreenCTM()!
    const length = Math.hypot(a, b)
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, dx: a / length, dy: b / length }
  }, grip)
  return (pixels: number) => ({ x: x + dx * pixels, y: y + dy * pixels })
}

async function grab(page: Page, guide: Locator, grip: 'arrow' | 'value' = 'arrow') {
  const point = await aim(guide, grip)
  await page.mouse.move(point(0).x, point(0).y)
  await page.mouse.down()
  return (pixels: number) => page.mouse.move(point(pixels).x, point(pixels).y, { steps: 4 })
}

async function expectLabel(guide: Locator, value: number) {
  await expect
    .poll(async () => {
      const label = (await guide.locator('text').textContent()) ?? ''
      return Number(label.replace('−', '-').match(/-?[\d.]+(?=\s*mm)/)?.[0])
    })
    .toBe(value)
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
})

test('a fillet arrow updates the model while held, and dragging its readout reduces the radius', async ({
  page,
}) => {
  const radius = field(page, 'Radius')
  const guide = handle(page, 'radius')
  await button(page, 'Fillet').click()
  await expect(guide).toHaveCount(0)
  await page.mouse.click(...(await pickPoint(page, 'vertical4', true)))
  await radius.fill('3.5')
  await expectLabel(guide, 3.5)
  const preview = await page.locator('#details').innerText()
  const pull = await grab(page, guide)
  await pull(32)
  const larger = Number(await radius.inputValue())
  expect(larger).toBeGreaterThan(3.5)
  await expectLabel(guide, larger)
  expect(await page.locator('#details').innerText()).not.toEqual(preview)
  await page.mouse.up()
  const push = await grab(page, guide, 'value')
  await push(-15)
  await page.mouse.up()
  const smaller = Number(await radius.inputValue())
  expect(smaller).toBeLessThan(larger)
  await expectLabel(guide, smaller)
  expect((await saved(page)).features).toHaveLength(2)
  await button(page, 'Accept').click()
  await expect(guide).toHaveCount(0)
  expect((await saved(page)).features[2]).toMatchObject({ dress: 1, edge: 204, radius: smaller })
  await page.locator('[data-act=undo]').click()
  expect((await saved(page)).features).toHaveLength(2)
})

test('pressing middle during a fillet drag pans without changing the current radius', async ({ page }) => {
  await button(page, 'Fillet').click()
  await page.mouse.click(...(await pickPoint(page, 'vertical4', true)))
  const guide = handle(page, 'radius')
  const radius = field(page, 'Radius')
  const start = await aim(guide, 'arrow')
  await page.mouse.move(start(0).x, start(0).y)
  await page.mouse.down()
  const { x, y } = start(21)
  await page.mouse.move(x, y)
  const draft = await radius.inputValue()
  const origin = () =>
    page.locator('#work').evaluate((work) => {
      const { x, y } = work.querySelector('.world-origin .zero')!.getBoundingClientRect()
      return { x, y }
    })
  const before = await origin()
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(x + 39, y + 28, { steps: 4 })
  await expect.poll(origin, { timeout: 1500 }).toEqual({
    x: expect.closeTo(before.x + 39, 2),
    y: expect.closeTo(before.y + 28, 2),
  })
  await page.mouse.up({ button: 'middle' })
  await page.mouse.up()
  await expect(radius).toHaveValue(draft)
  await expect(page.locator('#mouse-action')).toBeEmpty()
  await expect(page.locator('#guides')).not.toHaveClass(/dragging-dimension/)
})

test('selected chamfer edges share one drag dimension and cancelling an edit keeps the accepted size', async ({
  page,
}) => {
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await page.keyboard.down('Control')
  await page.mouse.click(...(await pickPoint(page, 'vertical1')))
  await page.keyboard.up('Control')
  await button(page, 'Chamfer').click()
  await expect(page.locator('.reference-edge')).toHaveCount(2)
  const guide = handle(page, 'bevel')
  const distance = field(page, 'Distance')
  const initial = Number(await distance.inputValue())
  const drag = await grab(page, guide)
  await drag(24)
  await page.mouse.up()
  const bevel = Number(await distance.inputValue())
  expect(bevel).toBeGreaterThan(initial)
  await button(page, 'Accept').click()
  const accepted = await saved(page)
  expect(accepted.features[2]).toMatchObject({ dress: 2, bevel, extra_edges: [{ reference: 2, edge: 201 }] })
  await button(page, 'Chamfer 1').dblclick()
  await expectLabel(guide, bevel)
  const edit = await grab(page, guide)
  await edit(-14)
  await page.mouse.up()
  expect(Number(await distance.inputValue())).toBeLessThan(bevel)
  await page.keyboard.press('Escape')
  await expect(guide).toHaveCount(0)
  expect(await saved(page)).toEqual(accepted)
})

test('Offset Edge can cross zero using the arrow after the free mouse preview is held', async ({ page }) => {
  const point = await pickPoint(page, 'top3')
  await page.mouse.click(...point)
  await page.keyboard.press('o')
  await page.mouse.click(...point)
  const free = button(page, 'Drag distance')
  await expect(free).toHaveAttribute('aria-pressed', 'false')
  const distance = field(page, 'Distance')
  const guide = handle(page, 'thickness')
  await distance.fill('2')
  const drag = await grab(page, guide)
  await drag(-36)
  await page.mouse.up()
  const signed = Number(await distance.inputValue())
  expect(signed).toBeLessThan(0)
  await expectLabel(guide, signed)
  await expect(free).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[2]).toMatchObject({ shell_kind: 51, edge: 3, thickness: signed })
  await button(page, 'Offset Edge 1').dblclick()
  await expectLabel(guide, signed)
})

test('Offset Edge from the ribbon stays steady until grabbed and recovers from invalid sizes', async ({
  page,
}) => {
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await page.getByRole('tab', { name: 'Modify', exact: true }).click()
  await button(page, 'Offset Edge').click()
  const guide = handle(page, 'thickness')
  const distance = field(page, 'Distance')
  await expect(button(page, 'Drag distance')).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.move(...(await pickPoint(page, 'vertical1', true)))
  await expect(distance).toHaveValue('2.00')
  await distance.fill('3.25')
  await expectLabel(guide, 3.25)
  const drag = await grab(page, guide)
  await drag(260)
  await expect(button(page, 'Accept')).toBeDisabled()
  await expectLabel(guide, Number(await distance.inputValue()))
  await drag(0)
  await page.mouse.up()
  await expect(distance).toHaveValue('3.25')
  await expect(button(page, 'Accept')).toBeEnabled()
  await button(page, 'Change edge').click()
  await expect(guide).toHaveCount(0)
})

test('a rounded block and a dome have a grip even after their source edges or cap disappear', async ({
  page,
}) => {
  for (const dome of [false, true]) {
    const doc = extrusion()
    doc.name = dome ? 'Dome handle' : 'Rounded block handle'
    doc.features = [
      feature({ name: 'Stock', width: 44, length: 32, depth: 15, shape: dome ? 1 : 0 }),
      feature(
        dome
          ? { name: 'Crown', shell_kind: 43, face: 1, reference: 1, thickness: 4 }
          : { name: 'Round', dress: 1, edge: 300, reference: 1, radius: 4 },
      ),
    ]
    await openProject(page, doc)
    await button(page, doc.features[1].name).dblclick()
    const guide = handle(page, dome ? 'thickness' : 'radius')
    const drag = await grab(page, guide)
    await drag(14)
    await page.mouse.up()
    const value = Number(await field(page, dome ? 'Height' : 'Radius').inputValue())
    expect(value).toBeGreaterThan(4)
    await expectLabel(guide, value)
    await button(page, 'Accept').click()
    await expect(page.locator('#properties')).toBeHidden()
  }
})

test('a rim grip supports fine adjustment and linked dimensions stay locked', async ({ page }) => {
  const doc = extrusion()
  doc.name = 'Cylinder with linked height'
  doc.features = [
    feature({ name: 'Cylinder', shape: 1, width: 40, depth: 20, parameters: 'depth = 20' }),
    feature({ name: 'Rim', dress: 1, reference: 1, edge: 301, radius: 2 }),
  ]
  await openProject(page, doc)
  await button(page, 'Cylinder').dblclick()
  await expect(field(page, 'Height')).toHaveAttribute('readonly', '')
  await expect(page.locator('.handle')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await button(page, 'Rim').dblclick()
  const guide = handle(page, 'radius')
  const drag = await grab(page, guide)
  await page.keyboard.down('Shift')
  await drag(6)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  const radius = Number(await field(page, 'Radius').inputValue())
  expect(radius).toBeGreaterThan(2)
  expect(radius).toBeLessThan(3)
  await expectLabel(guide, radius)
  await button(page, 'Accept').click()
  expect((await saved(page)).features[1].radius).toBeCloseTo(radius, 6)
})

test.describe('touch', () => {
  test.use({ hasTouch: true })

  test('cancelling a touch drag restores the exact Press Pull draft without orbiting', async ({ page }) => {
    await page.touchscreen.tap(...(await pickPoint(page, 'topFace')))
    await page.keyboard.press('q')
    const distance = field(page, 'Distance')
    await distance.fill('3.25')
    const guide = handle(page, 'thickness')
    await expectLabel(guide, 3.25)
    const point = await aim(guide, 'arrow')
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(36)] })
    await expect.poll(async () => Number(await distance.inputValue())).toBeGreaterThan(3.25)
    await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await expect(distance).toHaveValue('3.25')
    await expectLabel(guide, 3.25)
    await expect(page.locator('#view-name')).toHaveText('Isometric')
    expect((await saved(page)).features).toHaveLength(2)
  })
})
