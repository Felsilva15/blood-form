import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const center = (page: Page, selector = '.world-origin .zero') =>
  page.locator('main').evaluate((workspace, query) => {
    // The guides SVG is redrawn each frame. Read the current node and its
    // bounds together, so the position cannot come from a detached marker.
    const box = workspace.querySelector(query)!.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }, selector)
const zero = 'X 0.00 Y 0.00 Z 0.00'
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features[0])

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('.world-origin .zero')).toBeVisible()
})

test('blank canvas centers world zero and colors planes by their normal in both themes', async ({ page }) => {
  expect(await center(page)).toEqual(await center(page, '#work'))
  await expect(page.locator('.world-origin text')).toHaveText(['X', 'Y', 'Z'])
  await expect(page.locator('#triad')).toHaveCount(0)
  await expect(page.locator('#work #coords')).toHaveText(zero)
  await expect(page.locator('#work #coords')).toBeVisible()
  for (const scheme of ['Light', 'Dark']) {
    await button(page, 'File').click()
    await button(page, 'Appearance').click()
    await button(page, scheme).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme.toLowerCase())
    const colors = new Set<string>()
    for (const [axis, action] of [
      ['X', 'right-view'],
      ['Y', 'front'],
      ['Z', 'plane'],
    ]) {
      const tint = await page
        .locator(`.planes [data-act="${action}"] svg`)
        .evaluate((icon) => getComputedStyle(icon).color)
      expect(tint).toMatch(/^rgb\(/)
      colors.add(tint)
      await expect(page.locator(`.world-origin [data-axis="${axis}"] text`)).toHaveCSS('fill', tint)
      const plane = page.locator(`.datum.principal[data-act="${action}"]`)
      await expect(plane.locator('text')).toHaveCSS('fill', tint)
      await expect(plane.locator('polygon')).toHaveCSS('stroke', tint)
      await expect(plane.locator('polygon')).toHaveCSS('fill', tint)
    }
    expect(colors.size).toBe(3)
  }
  await button(page, 'Top').click()
  await expect(page.locator('.datum.picked polygon')).toHaveCSS('stroke-width', '2.5px')
})

test('coordinates stay in the bottom right of the viewport and clear the active tool', async ({ page }) => {
  const coords = page.locator('#work #coords')
  await expect(page.locator('footer #coords')).toHaveCount(0)
  await expect(coords).toHaveCSS('pointer-events', 'none')
  for (const width of [1440, 1024, 740, 390, 320]) {
    await page.setViewportSize({ width, height: 770 })
    await button(page, 'Sketch').click()
    await button(page, 'Rectangle').click()
    const work = (await page.locator('#work').boundingBox())!
    await page.mouse.move(work.x + work.width * 0.8, work.y + work.height * 0.4)
    await expect(coords).toBeInViewport({ ratio: 1 })
    const box = (await coords.boundingBox())!
    expect(work.x + work.width - box.x - box.width).toBeLessThanOrEqual(16)
    expect(work.y + work.height - box.y - box.height).toBeLessThanOrEqual(16)
    for (const item of ['#camera', '#properties', '#message', 'footer']) {
      const other = await page.locator(item).boundingBox()
      if (!other) continue
      expect(
        box.x + box.width <= other.x ||
          box.x >= other.x + other.width ||
          box.y + box.height <= other.y ||
          box.y >= other.y + other.height,
        item + ' at ' + width,
      ).toBe(true)
    }
    await page.keyboard.press('Escape')
  }
})

test('the origin axes follow the camera without intercepting picks', async ({ page }) => {
  const axes = page.locator('.world-origin')
  await expect(axes).toHaveCSS('pointer-events', 'none')
  await expect(axes.locator('[data-axis] > circle')).toHaveCount(0)
  await page.locator('#cube [data-view=Top]').click()
  await expect(axes.locator('[data-axis=Z] > circle')).toBeVisible()
  await expect(axes.locator('[data-axis] text')).toHaveText(['X', 'Y', 'Z'])
  const origin = await center(page)
  expect((await center(page, '[data-axis=X] text')).x).toBeGreaterThan(origin.x)
  expect((await center(page, '[data-axis=Y] text')).y).toBeLessThan(origin.y)
})

test('first click snaps to zero and stays anchored through pan until the second click', async ({ page }) => {
  await button(page, 'Sketch').click()
  await button(page, 'Rectangle').click()
  await expect(page.locator('#properties')).toContainText('Click to anchor')
  const { x, y } = await center(page)
  await page.mouse.move(x + 6, y + 3)
  await expect(page.locator('.sketch-snap')).toBeVisible()
  await expect(page.locator('#work #coords')).toHaveText(zero)
  await page.mouse.click(x + 6, y + 3)
  await expect(page.locator('.sketch-anchor')).toBeVisible()
  await expect(page.locator('#message')).toContainText('First point anchored')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.mouse.move(x + 55, y - 35)
  await expect(page.locator('polygon.preview')).toBeVisible()
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(x + 100, y + 5, { steps: 4 })
  await page.mouse.up({ button: 'middle' })
  await expect.poll(() => center(page)).toEqual({ x: x + 45, y: y + 40 })
  expect(await center(page, '.sketch-anchor circle')).toEqual(await center(page))
  await page.mouse.move(x + 250, y - 90)
  await page.mouse.click(x + 250, y - 90)
  await expect(page.locator('.sketch-anchor')).toHaveCount(0)
  await expect(button(page, 'Accept')).toBeEnabled()
  await button(page, 'Accept').click()
  const sketch = await saved(page)
  expect(sketch.x).toBe(sketch.width / 2)
  expect(sketch.y).toBe(sketch.length / 2)
  await button(page, 'Sketch 1').click()
  await button(page, 'Extrude').click()
  await button(page, 'Accept').click()
  await expect(page.locator('#parts .count')).toHaveText('1')
})

test('a Front sketch can re-anchor and turn off origin snapping', async ({ page }) => {
  await button(page, 'Front').click()
  await button(page, 'Sketch').click()
  await button(page, 'Center rectangle').click()
  const { x, y } = await center(page)
  await page.mouse.click(x, y)
  await expect(page.locator('.sketch-anchor')).toBeVisible()
  await page.keyboard.press('Backspace')
  await expect(page.locator('.sketch-anchor')).toHaveCount(0)
  await page.locator('[data-menu=snap]').click()
  await page.locator('#menu').getByText('Snap off', { exact: true }).click()
  await page.mouse.click(x + 6, y + 3)
  await expect(page.locator('.sketch-anchor')).toBeVisible()
  await expect(page.locator('.sketch-snap')).toHaveCount(0)
  expect((await center(page, '.sketch-anchor circle')).x).toBeCloseTo(x + 6)
  await expect(page.locator('#coords')).toHaveText(/^X [0-9]+\.[0-9]{2} Y 0.00 Z -[0-9]+\.[0-9]{2}$/)
  await page.mouse.click(x + 111, y + 80)
  await button(page, 'Accept').click()
  const sketch = await saved(page)
  expect(sketch.support).toBe(1)
  expect(sketch.x).toBeGreaterThan(0)
  expect(sketch.y).toBeLessThan(0)
})

test('small screens show world coordinates over the canvas and clear them when the pointer leaves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 770 })
  const coords = page.locator('#work #coords')
  await expect(coords).toBeInViewport({ ratio: 1 })
  await expect.poll(() => center(page)).toEqual(await center(page, '#work'))
  const { x, y } = await center(page)
  await page.mouse.move(x + 24, y - 33)
  await expect(coords).not.toHaveText(zero)
  await page.mouse.move(2, 5)
  await expect(coords).toHaveText(zero)
  await expect(page.locator('footer')).toBeInViewport({ ratio: 1 })
})
