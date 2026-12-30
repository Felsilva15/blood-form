import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 1280, height: 648 } })

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

type Point = [number, number]

// Use browser touch input so capture, cancellation and the click after a tap
// follow the same event sequence as Android Chrome.
async function fingers(page: Page) {
  const session = await page.context().newCDPSession(page)
  return (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', ...points: Point[]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    })
}

async function origin(page: Page) {
  return page.locator('#work').evaluate((work) => {
    const { x, y, width, height } = work.querySelector('.world-origin .zero')!.getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  })
}

test('two fingers pan over reference planes without picking or orbiting', async ({ page }) => {
  const touch = await fingers(page)
  const { x, y } = await origin(page)
  await touch('touchStart', [x - 40, y], [x + 40, y])
  await touch('touchMove', [x + 10, y + 24], [x + 90, y + 24])
  await touch('touchEnd')
  await expect.poll(() => origin(page)).toEqual({ x: expect.closeTo(x + 50), y: expect.closeTo(y + 24) })
  await expect(page.locator('#zoom-level')).toHaveText('100%')
  await expect(page.locator('#view-name')).toHaveText('Isometric')
  await expect(page.locator('.datum.picked')).toHaveCount(0)
  await page.touchscreen.tap(x + 50, y + 24)
  await expect(page.locator('.datum.picked')).toHaveCount(1)
})

test('pinching after an orbit uses the current finger position and zooms around the fingers', async ({
  page,
}) => {
  const touch = await fingers(page)
  await touch('touchStart', [365, 200])
  await touch('touchMove', [465, 200])
  await expect(page.locator('#view-name')).toHaveText('Custom')
  const before = await origin(page)
  await touch('touchStart', [465, 200], [665, 200])
  await touch('touchMove', [465, 200], [705, 200])
  await touch('touchEnd')
  await expect(page.locator('#zoom-level')).toHaveText('120%')
  // The stationary fingertip stays over the same point on the workplane.
  await expect
    .poll(() => origin(page))
    .toEqual({
      x: expect.closeTo(465 + (before.x - 465) * 1.2),
      y: expect.closeTo(200 + (before.y - 200) * 1.2),
    })
})

test('holding the canvas opens the selection menu and releasing keeps it open', async ({ page }) => {
  const touch = await fingers(page)
  await touch('touchStart', [370, 190])
  const menu = page.locator('#menu')
  await expect(menu).toBeVisible({ timeout: 2000 })
  await touch('touchEnd')
  await menu.getByText('Box selection', { exact: true }).tap()
  await expect(page.locator('#message')).toContainText('Box')
})

test('touch controls are discoverable from the viewport in both themes', async ({ page }) => {
  for (const theme of ['Light', 'Dark']) {
    await page.locator('footer [data-menu=preferences]').tap()
    await page.locator('#menu').getByRole('button', { name: theme, exact: true }).tap()
    await page.locator('#camera [data-act=help]').tap()
    await expect(page.locator('dialog .touch-help')).toBeInViewport()
    await page.getByRole('button', { name: 'Done', exact: true }).tap()
  }
})

test('portrait touch editing keeps only deliberate sketch points through navigation', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1100 })
  const touch = await fingers(page)
  await page.locator('#tools [data-act=sketch]').tap()
  await page.locator('#tools [data-act=sketch0]').tap()
  await expect(page.locator('#view-name')).toHaveText('Top')
  await touch('touchStart', [365, 380])
  await touch('touchMove', [395, 420])
  await touch('touchStart', [395, 420], [555, 420])
  await touch('touchMove', [395, 425], [555, 425])
  await touch('touchEnd')
  await expect(page.locator('.sketch-anchor')).toHaveCount(0)
  await expect(page.locator('#message')).toContainText('Pick two opposite corners')
  await page.touchscreen.tap(350, 420)
  await expect(page.locator('.sketch-anchor')).toBeVisible()
  await touch('touchStart', [420, 580], [560, 580])
  await touch('touchMove', [420, 590], [560, 590])
  await touch('touchCancel')
  await expect(page.locator('.sketch-anchor')).toBeVisible()
  await page.touchscreen.tap(610, 650)
  const accept = page.getByRole('button', { name: 'Accept', exact: true })
  await accept.tap()
  await page.locator('[data-region]').tap()
  await page.locator('#tools [data-act=extrude]').tap()
  await expect(page.locator('#properties [data-key=depth]')).toBeVisible()
  await accept.tap()
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(2)
  await expect(page.locator('#parts .count')).toHaveText('1')
})
