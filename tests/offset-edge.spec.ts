import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { feature } from '../src/project.ts'
import { pickPoint } from './fixture-picks.ts'
import { extrusion } from './fixtures.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const distance = (page: Page) => page.getByRole('spinbutton', { name: 'Distance', exact: true })
const gap = (page: Page) => page.getByRole('combobox', { name: 'Gap fill' })
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
})

test('middle pan leaves the free offset distance unchanged when the mouse resumes', async ({ page }) => {
  const [x, y] = await pickPoint(page, 'top3')
  await page.mouse.click(x, y)
  await page.keyboard.press('o')
  await page.mouse.move(x + 30, y)
  const draft = await distance(page).inputValue()
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(x + 72, y - 18, { steps: 4 })
  await page.mouse.up({ button: 'middle' })
  await page.mouse.move(x + 72, y - 24)
  await expect(distance(page)).toHaveValue(draft, { timeout: 1500 })
  await page.mouse.move(x + 30, y - 24)
  expect(Number(await distance(page).inputValue())).toBeLessThan(Number(draft))
})

test('O previews a signed distance, click holds it, D resumes and right-click records one edit', async ({
  page,
}) => {
  const before = await saved(page)
  const [x, y] = await pickPoint(page, 'top3')
  await page.mouse.click(x, y)
  await page.keyboard.press('o')
  const drag = page.locator('[data-act=offset-drag]')
  await expect(drag).toHaveAttribute('aria-pressed', 'true')
  await expect(distance(page)).toHaveValue('2.00')
  await expect(page.locator('.finish-edges li')).toHaveText('Extrude 1 · Top edge 3')
  // An offset has no primitive width, length or depth handles of its own.
  await expect(page.locator('#guides .dim [data-field]')).toHaveCount(0)
  await page.mouse.move(x + 35, y)
  const positive = Number(await distance(page).inputValue())
  expect(positive).toBeGreaterThan(2)
  await page.keyboard.press('d')
  await expect(drag).toHaveAttribute('aria-pressed', 'true')
  expect(Number(await distance(page).inputValue())).toBe(positive)
  await page.mouse.click(x + 35, y)
  await expect(drag).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.move(x + 60, y)
  expect(Number(await distance(page).inputValue())).toBe(positive)
  await page.keyboard.press('d')
  await page.mouse.down()
  await page.mouse.move(x - 25, y, { steps: 4 })
  await page.mouse.up()
  await expect(drag).toHaveAttribute('aria-pressed', 'false')
  const negative = Number(await distance(page).inputValue())
  expect(negative).toBeLessThan(0)
  for (const value of ['1', '2', '0', '1']) {
    await page.keyboard.press('v')
    await expect(gap(page)).toHaveValue(value)
  }
  await page.keyboard.press('s')
  await expect(button(page, 'Symmetric')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#details')).toContainText('162.56 cm³')
  expect(await saved(page)).toEqual(before)
  await page.mouse.click(x - 25, y, { button: 'right' })
  await expect(page.locator('#properties')).toBeHidden()
  const after = await saved(page)
  expect(after.features).toHaveLength(3)
  expect(after.features[2]).toMatchObject({
    name: 'Offset Edge 1',
    shell_kind: 51,
    reference: 2,
    edge: 3,
    thickness: negative,
    open_face: 1,
    symmetric: true,
  })
  await page.locator('[data-act=undo]').click()
  expect(await saved(page)).toEqual(before)
  await page.locator('[data-act=redo]').click()
  expect(await saved(page)).toEqual(after)
  await page.reload()
  await button(page, 'Offset Edge 1').dblclick()
  await expect(page.locator('#guides .dim [data-field]')).toHaveCount(0)
  expect(Number(await distance(page).inputValue())).toBe(negative)
  await expect(gap(page)).toHaveValue('1')
  await expect(drag).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('s')
  await expect(button(page, 'One side')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  expect(await saved(page)).toEqual(after)
})

test('multiple picks survive repicking and editing, and invalid distances never commit', async ({ page }) => {
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await page.keyboard.down('Control')
  await page.mouse.click(...(await pickPoint(page, 'vertical1')))
  await page.keyboard.up('Control')
  await page.keyboard.press('o')
  const refs = page.locator('.finish-edges li')
  await expect(refs).toHaveCount(2)
  await expect(page.locator('.reference-edge')).toHaveCount(2)
  const ok = button(page, 'Accept')
  await distance(page).fill('0')
  await expect(ok).toBeDisabled()
  await expect(page.locator('#error')).toContainText('0.01 mm')
  await page.mouse.click(...(await pickPoint(page, 'topFace', true)), { button: 'right' })
  await expect(ok).toBeDisabled()
  expect((await saved(page)).features).toHaveLength(2)
  await distance(page).fill('4')
  await gap(page).selectOption({ label: 'Natural' })
  await ok.click()
  expect((await saved(page)).features[2]).toMatchObject({
    reference: 2,
    edge: 3,
    extra_edges: [{ reference: 2, edge: 201 }],
    thickness: 4,
    open_face: 2,
  })
  await page.reload()
  await button(page, 'Offset Edge 1').dblclick()
  await expect(refs).toHaveCount(2)
  await button(page, 'Clear all').click()
  await expect(ok).toBeDisabled()
  await page.mouse.click(...(await pickPoint(page, 'top3', true)))
  await expect(gap(page)).toHaveValue('2')
  await expect(distance(page)).toHaveValue('4.00')
  await page.mouse.click(...(await pickPoint(page, 'vertical1', true)))
  await expect(refs).toHaveCount(2)
  await button(page, 'Remove Vertical edge 1 from Extrude 1').click()
  await distance(page).fill('5')
  await ok.click()
  const changed = (await saved(page)).features
  expect(changed).toHaveLength(3)
  expect(changed[2].extra_edges).toBeUndefined()
  expect(changed[2].thickness).toBe(5)
})

test('search starts without a selection, and a new seam and its adjacent region are pickable', async ({
  page,
}) => {
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Offset Edge')
  await button(page, 'Offset Edge').click()
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.mouse.click(...(await pickPoint(page, 'top3', true)))
  await distance(page).fill('20')
  await button(page, 'Accept').click()
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  // The inset bisects the 40 mm cap. Pick it away from the origin marker.
  const r = (await page.locator('#work').boundingBox())!
  const x = r.x + r.width / 2 + 45
  const y = r.y + r.height / 2 - Math.min(7, r.height * 0.01)
  await page.mouse.click(x, y)
  await expect(page.locator('#message')).toContainText('Offset edge 1')
  await page.keyboard.press('o')
  await expect(page.locator('.finish-edges li')).toHaveText('Offset Edge 1 · Offset edge 1')
  await distance(page).fill('4')
  await button(page, 'Accept').click()
  // The newer offset subdivides one side of the old seam. Its pick still
  // belongs to the first feature, even though the support IDs have changed.
  await page.mouse.click(x, y, { button: 'right' })
  await page.locator('#menu [data-choice=modify63]').click()
  await expect(page.locator('.finish-edges li')).toHaveText('Offset Edge 1 · Offset edge 1')
  await page.keyboard.press('Escape')
  await page.locator('[data-act=undo]').click()
  await page.mouse.click(x, y + 55)
  await page.keyboard.press('q')
  await expect(page.locator('#properties')).toContainText('Offset Edge 1 · Region')
  await distance(page).fill('5')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('170.56 cm³')
})

test('a rim offset can be picked on a curved wall without a planar sketch frame', async ({ page }) => {
  const doc = extrusion()
  doc.name = 'Cylinder'
  doc.features = [
    feature({ name: 'Stock', shape: 1, width: 40, depth: 24 }),
    feature({ name: 'Band', shell_kind: 51, reference: 1, edge: 301, thickness: -12 }),
  ]
  await openProject(page, doc)
  await page.locator('#cube [data-view=Front]').click()
  await expect(page.locator('#view-name')).toHaveText('Front')
  const r = (await page.locator('#work').boundingBox())!
  await page.mouse.click(r.x + r.width / 2 + 45, r.y + r.height / 2 - Math.min(7, r.height * 0.01))
  await expect(page.locator('#message')).toContainText('Offset edge 1')
  await button(page, 'Band').dblclick()
  await expect(page.locator('.finish-edges li')).toHaveText('Stock · Top rim')
  await expect(distance(page)).toHaveValue('-12.00')
})

test('vertical pointer motion and returning to the drag origin preserve off-grid distances', async ({
  page,
}) => {
  await page.locator('footer [data-menu=snap]').click()
  await page.locator('#menu').getByText('5 mm', { exact: true }).click()
  const [x, y] = await pickPoint(page, 'top3')
  await page.mouse.click(x, y)
  await page.keyboard.press('o')
  for (const value of [2, 3.25]) {
    if (value !== 2) {
      await distance(page).fill(String(value))
      await page.keyboard.press('d')
    }
    await page.mouse.move(x, y + 60)
    expect(Number(await distance(page).inputValue())).toBe(value)
    await page.mouse.move(x + 34, y + 60)
    expect(Number(await distance(page).inputValue())).toBeGreaterThan(value)
    await page.mouse.move(x, y)
    expect(Number(await distance(page).inputValue())).toBe(value)
    await expect(button(page, 'Accept')).toBeEnabled()
  }
})

test('Enter activates the focused inspector button without prematurely accepting the offset', async ({
  page,
}) => {
  const before = await saved(page)
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await page.keyboard.down('Control')
  await page.mouse.click(...(await pickPoint(page, 'vertical1')))
  await page.keyboard.up('Control')
  await page.keyboard.press('o')
  await button(page, 'Symmetric').press('Enter')
  await expect(button(page, 'Symmetric')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Remove Vertical edge 1 from Extrude 1').press('Enter')
  await expect(page.locator('.finish-edges li')).toHaveCount(1)
  await page.locator('#properties [data-act=discard]').press('Enter')
  await expect(page.locator('#properties')).toBeHidden()
  expect(await saved(page)).toEqual(before)
})

test.describe('touch input', () => {
  test.use({ hasTouch: true, isMobile: true })
  test('touch picks add edges until Drag distance is requested, then resume orbit', async ({ page }) => {
    await page.keyboard.press('o')
    await page.touchscreen.tap(...(await pickPoint(page, 'top3', true)))
    const drag = button(page, 'Drag distance')
    await expect(drag).toHaveAttribute('aria-pressed', 'false')
    await page.touchscreen.tap(...(await pickPoint(page, 'vertical1', true)))
    await expect(page.locator('.finish-edges li')).toHaveCount(2)
    await drag.tap()
    const session = await page.context().newCDPSession(page)
    const swipe = async () => {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: 730, y: 440 }],
      })
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 786, y: 440 }] })
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await swipe()
    await expect(drag).toHaveAttribute('aria-pressed', 'false')
    const held = Number(await distance(page).inputValue())
    expect(held).toBeGreaterThan(2)
    await expect(page.locator('#view-name')).toHaveText('Isometric')
    await swipe()
    await expect(page.locator('#view-name')).toHaveText('Custom')
    expect(Number(await distance(page).inputValue())).toBe(held)
  })
})
