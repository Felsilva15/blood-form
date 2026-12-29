import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { pickPoint } from './fixture-picks'
import { extrusion, fastenedPair } from './fixtures.ts'
import { openProject } from './open-project.ts'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const selection = (p: Page) => p.locator('#tree .row.chosen')
async function load(page: Page) {
  await openProject(page, extrusion())
  await expect(page.locator('#parts .count')).toHaveText('1')
  await expect(page.locator('.datum')).toHaveCount(0)
}
async function drag(page: Page, button: 'left' | 'middle' | 'right', dx: number, dy: number) {
  await page.mouse.move(760, 383)
  await page.mouse.down({ button })
  await page.mouse.move(760 + dx, 383 + dy, { steps: 4 })
  await page.mouse.up({ button })
}
async function middleDrag(page: Page, dy = 33) {
  await drag(page, 'middle', 68, dy)
}
async function origin(page: Page) {
  // Read the current SVG from its stable parent while the viewport redraws.
  return page.locator('#work').evaluate((work) => {
    const { x, y, width, height } = work.querySelector('.world-origin .zero')!.getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  })
}
async function pan(page: Page) {
  const { x, y } = await origin(page)
  await middleDrag(page)
  await expect.poll(() => origin(page)).toEqual({ x: x + 68, y: y + 33 })
}
async function area(page: Page, mode: 'Box' | 'Lasso') {
  await page.mouse.click(380, 176, { button: 'right' })
  await page
    .locator('#menu')
    .getByText(mode + ' selection', { exact: true })
    .click()
  await expect(page.locator('#message')).toContainText(mode)
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('the mouse button and P show the six bindings without changing the active tool', async ({ page }) => {
  await button(page, 'Mouse controls and shortcuts (P)').click()
  const controls = page.locator('dialog .stat')
  const bindings = [
    ['Zoom', 'Shift + Ctrl/Cmd + middle drag'],
    ['Orbit', 'Shift + middle drag'],
    ['Pan', 'Middle drag'],
    ['Zoom toward the cursor', 'Wheel'],
    ['Select', 'Left click'],
    ['Context menu', 'Right click'],
  ]
  for (const [i, [label, keys]] of bindings.entries()) {
    await expect(controls.nth(i)).toHaveText(label + keys)
    await expect(controls.nth(i)).toBeInViewport()
  }
  await page.keyboard.press('Escape')
  await page.keyboard.press('p')
  await expect(page.locator('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#status')).toHaveText('Ready')
})

test('wheel zoom uses the same step with or without Shift', async ({ page }) => {
  const zoom = page.locator('#zoom-level')
  await page.mouse.move(760, 383)
  await page.mouse.wheel(0, -100)
  await expect(zoom).toHaveText('117%')
  await page.mouse.wheel(0, 100)
  await expect(zoom).toHaveText('100%')
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, -100)
  await page.keyboard.up('Shift')
  await expect(zoom).toHaveText('117%')
})

test('orbit can leave Top in either direction with Shift + middle drag', async ({ page }) => {
  await load(page)
  for (const dy of [80, -80]) {
    await page.locator('#cube [data-view=Top]').click()
    await expect(page.locator('#cube [data-view]')).toHaveCount(1)
    await page.keyboard.down('Shift')
    await drag(page, 'middle', 0, dy)
    await page.keyboard.up('Shift')
    await expect(page.locator('#cube [data-view]')).toHaveCount(2)
    await expect(page.locator('#cube [data-view=' + (dy > 0 ? 'Back' : 'Front') + ']')).toBeVisible()
  }
})

test('only middle drags navigate, left and right clicks select and open menus', async ({ page }) => {
  await load(page)
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  const { x, y } = await origin(page)
  for (const key of ['Shift', 'Control', 'Meta', null]) {
    if (key) await page.keyboard.down(key)
    for (const button of ['left', 'right'] as const) {
      await drag(page, button, 32, 40)
      await expect(page.locator('#view-name')).toHaveText('Top')
      expect(await origin(page)).toEqual({ x, y })
      await expect(page.locator('#zoom-level')).toHaveText('100%')
      await expect(page.locator('#menu')).toBeHidden()
      await expect(selection(page)).toHaveCount(0)
    }
    if (key) await page.keyboard.up(key)
  }
  await page.mouse.click(x, y)
  await expect(page.locator('#message')).toContainText('Face selected')
  await page.mouse.click(380, 176, { button: 'right' })
  await expect(page.locator('#menu')).toContainText('Box selection')
})

test('left and right drags over reference planes do not move the camera or act as clicks', async ({
  page,
}) => {
  await expect(page.locator('.datum.principal')).toHaveCount(3)
  expect(await page.evaluate(() => !!document.elementFromPoint(760, 383)?.closest('.datum'))).toBe(true)
  const before = await origin(page)
  for (const button of ['left', 'right'] as const) {
    await drag(page, button, 42, -60)
    await expect(page.locator('#view-name')).toHaveText('Isometric')
    expect(await origin(page)).toEqual(before)
    await expect(page.locator('.datum.picked')).toHaveCount(0)
    await expect(page.locator('#menu')).toBeHidden()
  }
  await page.mouse.click(760, 383)
  await expect(page.locator('.datum.picked')).toHaveCount(1)
})

test('wheel zoom keeps the point under the cursor fixed beside the inspector', async ({ page }) => {
  await load(page)
  await button(page, 'Extrude 1').dblclick()
  await expect(page.locator('[data-handle=depth]')).toBeVisible()
  const before = await origin(page)
  await page.mouse.move(before.x, before.y)
  await page.mouse.wheel(0, -100)
  await expect(page.locator('#zoom-level')).toHaveText('117%')
  const after = await origin(page)
  expect(after.x).toBeCloseTo(before.x, 0)
  expect(after.y).toBeCloseTo(before.y, 0)
})

test('middle drag on the extrusion handle pans without changing depth', async ({ page }) => {
  await load(page)
  await button(page, 'Extrude 1').dblclick()
  const depth = page.getByRole('spinbutton', { name: 'Depth' })
  await expect(depth).toHaveValue('2.00')
  const handle = page.locator('[data-handle=depth]')
  await handle.hover()
  const box = (await handle.boundingBox())!
  const before = await origin(page)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 40, { steps: 4 })
  await page.mouse.up({ button: 'middle' })
  await expect(depth).toHaveValue('2.00')
  await expect.poll(async () => (await origin(page)).y).toBeCloseTo(before.y + 40, 0)
})

test('Shift and Ctrl or Cmd with middle drag zoom without orbiting', async ({ page }) => {
  const zoom = page.locator('#zoom-level')
  await page.keyboard.down('Shift')
  for (const modifier of ['Control', 'Meta']) {
    await page.keyboard.down(modifier)
    await middleDrag(page, -60)
    await expect.poll(async () => parseInt(await zoom.innerText())).toBeGreaterThan(100)
    await middleDrag(page, 60)
    await expect(zoom).toHaveText('100%')
    await page.keyboard.up(modifier)
  }
  await page.keyboard.up('Shift')
  await expect(page.locator('#view-name')).toHaveText('Isometric')
})

test('middle drag pans and Shift + middle drag orbits over planes and during a sketch', async ({ page }) => {
  await expect(page.locator('.world-origin .zero')).toBeVisible()
  await pan(page)
  await expect(page.locator('#view-name')).toHaveText('Isometric')
  await page.keyboard.down('Shift')
  await middleDrag(page)
  await page.keyboard.up('Shift')
  await expect(page.locator('#view-name')).toHaveText('Custom')
  await button(page, 'Sketch').click()
  await button(page, 'Rectangle').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  await pan(page)
  await expect(page.locator('#view-name')).toHaveText('Top')
  await expect(page.locator('#tree .row')).toHaveCount(0)
  await page.mouse.click(690, 395)
  await pan(page)
  await page.keyboard.down('Shift')
  await middleDrag(page, -33)
  await page.keyboard.up('Shift')
  await expect(page.locator('#view-name')).toHaveText('Custom')
  await expect(page.locator('.sketch-anchor')).toBeVisible()
  await page.mouse.click(910, 520)
  await expect(page.locator('#tree .row')).toHaveCount(1)
  await expect(button(page, 'Accept')).toBeEnabled()
})

test('Ctrl and Shift independently toggle two faces and two edges of one feature', async ({ page }) => {
  await load(page)
  const message = page.locator('#message')
  await page.mouse.click(850, 320)
  await expect(message).toContainText('Face selected')
  await page.keyboard.down('Control')
  await page.mouse.click(850, 500)
  await expect(message).toContainText('2 selected')
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await page.keyboard.up('Control')
  await page.keyboard.down('Shift')
  await page.mouse.click(...(await pickPoint(page, 'vertical1')))
  await expect(message).toContainText('4 selected')
  await expect(page.locator('.chosen-edge')).toHaveCount(2)
  await page.mouse.click(...(await pickPoint(page, 'vertical1')))
  await expect(page.locator('.chosen-edge')).toHaveCount(1)
  await page.mouse.click(850, 500)
  await page.mouse.click(850, 320)
  await page.keyboard.up('Shift')
  await expect(message).toContainText('Top edge 3')
  await expect(selection(page)).toHaveText('Extrude 1')
  await button(page, 'Fillet').click()
  await expect(page.locator('#properties')).toContainText('Extrude 1 · Top edge 3')
})

test('tree and part picks toggle, Ctrl-drag stages the dragged feature copy with undo', async ({ page }) => {
  await load(page)
  const sketch = button(page, 'Sketch 1')
  const part = button(page, 'Part 1')
  await button(page, 'Extrude 1').click()
  await sketch.click({ modifiers: ['Control'] })
  await expect(selection(page)).toHaveCount(2)
  await sketch.click({ modifiers: ['Shift'] })
  await expect(selection(page)).toHaveText('Extrude 1')
  await part.click({ modifiers: ['Shift'] })
  await expect(part).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#message')).toContainText('2 selected')
  await part.click({ modifiers: ['Control'] })
  await expect(part).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#properties')).toBeHidden()
  await page.keyboard.down('Control')
  await sketch.hover()
  await page.mouse.down()
  await page.mouse.move(360, 420, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Control')
  await expect(selection(page)).toHaveText('Sketch 1 copy')
  await expect(button(page, 'Accept')).toBeEnabled()
  await button(page, 'Accept').click()
  await expect(page.locator('#tree .row')).toHaveCount(3)
  await page.locator('[data-act=undo]').click()
  await expect(page.locator('#tree .row')).toHaveCount(2)
  await page.locator('[data-act=redo]').click()
  await expect(page.locator('#tree .row').last()).toHaveText('Sketch 1 copy')
})

test('box picks only visible faces and Escape cancels a lasso without losing the set', async ({ page }) => {
  await load(page)
  await area(page, 'Box')
  await page.mouse.move(510, 180)
  await page.mouse.down()
  await page.mouse.move(1080, 710, { steps: 3 })
  await expect(page.locator('.selection-path')).toBeVisible()
  await page.mouse.up()
  await expect(page.locator('#message')).toContainText('3 selected')
  await expect(page.locator('.selection-path')).toHaveCount(0)
  await area(page, 'Lasso')
  await page.keyboard.press('Escape')
  await expect(page.locator('#message')).toContainText('3 selected')
  await page.keyboard.press('Escape')
  await expect(selection(page)).toHaveCount(0)
})

test('assembly box and freehand lasso select visible occurrences, including additive drag', async ({
  page,
}) => {
  await openProject(page, fastenedPair())
  await expect(page.locator('#parts .count')).toHaveText('1')
  await button(page, 'Assembly 1').click()
  await area(page, 'Box')
  await page.mouse.move(730, 440)
  await page.mouse.down()
  await page.mouse.move(500, 310, { steps: 3 })
  await page.mouse.up()
  await expect(selection(page)).toHaveText('Part 1 <1>')
  await area(page, 'Lasso')
  await page.keyboard.down('Shift')
  await page.mouse.move(880, 310)
  await page.mouse.down()
  await page.mouse.move(1070, 370, { steps: 4 })
  await page.mouse.move(1050, 560, { steps: 4 })
  await page.mouse.move(910, 470, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(selection(page)).toHaveCount(2)
  await page.keyboard.down('Control')
  await page.mouse.click(565, 410)
  await page.keyboard.up('Control')
  await expect(selection(page)).toHaveText('Part 1 <2>')
  await area(page, 'Lasso')
  // Bounding box crosses the second part but the actual L-shaped path does not.
  await page.mouse.move(400, 200)
  await page.mouse.down()
  for (const [x, y] of [
    [1100, 200],
    [1100, 240],
    [690, 240],
    [690, 520],
    [400, 520],
  ]) {
    await page.mouse.move(x, y, { steps: 4 })
  }
  await page.mouse.up()
  await expect(selection(page)).toHaveText('Part 1 <1>')
})

test('right-click reaches selection tools over a plane and over a sketch region', async ({ page }) => {
  await page.mouse.click(800, 420, { button: 'right' })
  await expect(page.locator('#menu [data-choice=box-select]')).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Sketch').click()
  await button(page, 'Rectangle').click()
  await page.mouse.click(677, 360)
  await page.mouse.click(929, 540)
  await button(page, 'Accept').click()
  const region = page.locator('[data-region]')
  await expect(region).toBeVisible()
  await region.click({ button: 'right' })
  await page.locator('#menu [data-choice=lasso-select]').click()
  await page.mouse.move(640, 305)
  await page.mouse.down()
  await page.mouse.move(930, 365, { steps: 4 })
  await page.mouse.move(830, 540, { steps: 4 })
  await page.mouse.up()
  await expect(selection(page)).toHaveText('Sketch 1')
  await expect(region).toHaveClass(/picked/)
  await region.click({ modifiers: ['Control'] })
  await expect(selection(page)).toHaveCount(0)
})

const savedProject = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))

test('preselected edges share a fillet, one undo and a persistent editable history row', async ({ page }) => {
  await load(page)
  const before = await savedProject(page)
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await page.keyboard.down('Control')
  await page.mouse.click(...(await pickPoint(page, 'vertical1')))
  await page.keyboard.up('Control')
  await expect(page.locator('.chosen-edge')).toHaveCount(2)
  await button(page, 'Fillet').click()
  const refs = page.locator('.finish-edges li')
  await expect(refs).toHaveText(['Extrude 1 · Top edge 3', 'Extrude 1 · Vertical edge 1'])
  await expect(page.locator('.reference-edge')).toHaveCount(2)
  const radius = page.getByRole('spinbutton', { name: 'Radius' })
  await radius.fill('6')
  await expect(page.locator('#details')).toContainText('161.55 cm³')
  expect(await savedProject(page)).toEqual(before)
  await button(page, 'Accept').click()
  const saved = await savedProject(page)
  expect(saved.features).toHaveLength(3)
  expect(saved.features[2]).toMatchObject({
    name: 'Fillet 1',
    radius: 6,
    reference: 2,
    edge: 3,
    extra_edges: [{ reference: 2, edge: 201 }],
  })
  await page.locator('[data-act=undo]').click()
  expect(await savedProject(page)).toEqual(before)
  await page.locator('[data-act=redo]').click()
  expect(await savedProject(page)).toEqual(saved)
  await page.reload()
  await button(page, 'Fillet 1').dblclick()
  await expect(refs).toHaveCount(2)
  await expect(page.locator('.reference-edge')).toHaveCount(2)
  await expect(radius).toHaveValue('6.00')
  await button(page, 'Remove Top edge 3 from Extrude 1').click()
  await expect(refs).toHaveText(['Extrude 1 · Vertical edge 1'])
  await expect(radius).toHaveValue('6.00')
  await page.mouse.click(...(await pickPoint(page, 'top3', true)))
  await expect(refs).toHaveCount(2)
  await radius.fill('4')
  await button(page, 'Accept').click()
  const changed = await savedProject(page)
  expect(changed.features).toHaveLength(3)
  expect(changed.features[2]).toMatchObject({
    radius: 4,
    reference: 2,
    edge: 201,
    extra_edges: [{ reference: 2, edge: 3 }],
  })
  await page.getByTitle('Suppress Fillet 1').click()
  await expect(page.locator('#details')).toContainText('162.56 cm³')
  await page.getByTitle('Restore Fillet 1').click()
  const volume = await page.locator('#details').innerText()
  await button(page, 'Assembly 1').click()
  await expect(page.locator('#details')).toContainText(volume.match(/\d+\.\d+ cm³/)![0])
})

test('pick and toggle chamfer edges in the live preview and reject invalid groups', async ({ page }) => {
  await load(page)
  await button(page, 'Chamfer').click()
  await page.mouse.click(...(await pickPoint(page, 'top3', true)))
  const distance = page.getByRole('spinbutton', { name: 'Distance' })
  await distance.fill('4')
  await page.mouse.click(...(await pickPoint(page, 'vertical4', true)))
  const refs = page.locator('.finish-edges li')
  await expect(refs).toHaveText(['Extrude 1 · Top edge 3', 'Extrude 1 · Vertical edge 4'])
  await expect(distance).toHaveValue('4.00')
  await expect(page.locator('.reference-edge')).toHaveCount(2)
  const preview = await page.locator('#details').innerText()
  await page.mouse.click(...(await pickPoint(page, 'vertical4', true)))
  await expect(refs).toHaveCount(1)
  expect(await page.locator('#details').innerText()).not.toEqual(preview)
  await page.mouse.click(...(await pickPoint(page, 'vertical4', true)))
  await distance.fill('80')
  await expect(button(page, 'Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('smaller')
  await distance.fill('4')
  await expect(button(page, 'Accept')).toBeEnabled()
  await button(page, 'Accept').click()
  const saved = await savedProject(page)
  expect(saved.features[2]).toMatchObject({
    name: 'Chamfer 1',
    bevel: 4,
    reference: 2,
    edge: 3,
    extra_edges: [{ reference: 2, edge: 204 }],
  })
  await button(page, 'Chamfer 1').dblclick()
  await button(page, 'Clear all').click()
  await expect(button(page, 'Accept')).toBeDisabled()
  await expect(page.locator('.reference-edge')).toHaveCount(0)
  await page.mouse.click(...(await pickPoint(page, 'vertical4', true)))
  await expect(distance).toHaveValue('4.00')
  await page.keyboard.press('Escape')
  expect(await savedProject(page)).toEqual(saved)
  await button(page, 'Chamfer 1').dblclick()
  await expect(refs).toHaveCount(2)
})

test('right-click on a selected edge keeps the set and ignores selected faces', async ({ page }) => {
  await load(page)
  await page.mouse.click(850, 320)
  await page.keyboard.down('Shift')
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await page.mouse.click(...(await pickPoint(page, 'vertical1')))
  await page.keyboard.up('Shift')
  await page.mouse.click(...(await pickPoint(page, 'top3')), { button: 'right' })
  await page.locator('#menu [data-choice=chamfer]').click()
  await expect(page.locator('.finish-edges li')).toHaveCount(2)
  await expect(page.locator('.reference-edge')).toHaveCount(2)
})
