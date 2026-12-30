import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const app = pathToFileURL(resolve('dist/BloodForm.html')).href

test.use({ viewport: { width: 800, height: 1100 }, hasTouch: true, isMobile: true })

test('a browser without multisampling can still render and open a sample', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = new Proxy(original, {
      apply(target, canvas, args) {
        if (args[0] === 'webgl2' && args[1]?.antialias) return null
        return Reflect.apply(target, canvas, args)
      },
    })
  })
  await page.goto(app)
  await expect(page.locator('#loading')).toBeHidden()
  await page.locator('header [data-act=home-screen]').tap()
  const sample = page.locator('.home-sample').first()
  await expect
    .poll(() =>
      sample.locator('canvas').evaluate((c: HTMLCanvasElement) =>
        c
          .getContext('2d')!
          .getImageData(0, 0, c.width, c.height)
          .data.some((value) => value > 0),
      ),
    )
    .toBe(true)
  await sample.tap()
  await expect(page.locator('#doc-name')).toHaveText('Centrifugal impeller')
  await expect(page.locator('#parts .count')).toHaveText('1')
})

test('a browser without WebGL 2 shows the graphics requirement at startup', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto(app)
  await expect(page.locator('#loading')).toContainText('WebGL 2')
  await expect(page.locator('#loading')).toBeInViewport()
})
