import { chromium, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Use the same Blood model, camera and renderer as the Home screen. Render at
// double resolution before compositing so the vane edges survive downsampling.
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page.addStyleTag({
    content: '.home-sample[aria-label="Centrifugal impeller"] canvas { width: 800px; height: 800px }',
  })
  if (!(await page.locator('#home-screen').isVisible()))
    await page.locator('header [data-act=home-screen]').click()
  const canvas = page.getByRole('button', { name: 'Centrifugal impeller' }).locator('canvas')
  await expect(canvas).toHaveJSProperty('width', 1600)
  const model = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL())
  const logo = await readFile('brand/BloodForm.svg', 'utf8')
  const card = await context.newPage()
  await card.setViewportSize({ width: 1200, height: 630 })
  await card.setContent(`<!doctype html>
    <style>
      body { margin: 0; overflow: hidden; background: #101013; color: #f5f6fa;
             font-family: "Helvetica Neue", Arial, sans-serif }
      .grid { position: absolute; inset: 0;
              background: radial-gradient(circle, #3b3c47 1.1px, transparent 1.5px) center / 26px 26px;
              mask-image: linear-gradient(90deg, transparent 15%, black 82%) }
      main { position: absolute; top: 196px; left: 68px }
      main svg { width: 510px; display: block; fill: #eb2943 }
      p { margin: 36px 0 0; font-size: 50px; font-weight: 500; letter-spacing: -1.35px; line-height: 1.12 }
      span { color: #bcbcc6 }
      img { position: absolute; width: 636px; left: 557px; top: -5px;
            filter: brightness(1.05) saturate(.45) contrast(1.17) }
      .guides { position: absolute; inset: 0; fill: none }
    </style>
    <div class="grid"></div>
    <svg class="guides" viewBox="0 0 1200 630">
      <g stroke-width="1.5">
        <path stroke="#74747c" stroke-dasharray="30 8 5 8" d="M875 30V600 M543 341H1200"/>
        <ellipse stroke="#fa526e" cx="875" cy="341" rx="275" ry="195" stroke-dasharray="12 8"/>
      </g>
      <g fill="#101013" stroke="#fc4e6d" stroke-width="2">
        <circle r="5" cx="600" cy="341"/>
        <circle r="5" cx="1150" cy="341"/>
        <circle r="5" cx="875" cy="536"/>
      </g>
    </svg>
    <img src="${model}" alt="Centrifugal impeller">
    <main>${logo}<p>Parametric CAD<br><span>in your browser.</span></p></main>`)
  await card.locator('img').evaluate((el: HTMLImageElement) => el.decode())
  await card.screenshot({ path: 'public/bloodform-share.png' })
} finally {
  await browser.close()
}
