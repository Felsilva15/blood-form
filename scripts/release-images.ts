import { chromium, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { extrusion, housing } from '../tests/fixtures.ts'
import { openProject } from '../tests/open-project.ts'

// Render only the local, compiled application in a disposable offline context.
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  for (const name of ['BloodForm', 'mark']) {
    const svg = await readFile('brand/' + name + '.svg', 'utf8')
    const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg)!
    const scale = name === 'mark' ? 1024 / Number(width) : 4
    await page.setViewportSize({
      width: Math.round(Number(width) * scale),
      height: Math.round(Number(height) * scale),
    })
    await page.setContent('<style>body{margin:0}svg{width:100%;display:block}</style>' + svg)
    await page.screenshot({ path: 'brand/' + name + '.png', omitBackground: true })
    if (name === 'BloodForm') {
      await page.setViewportSize({ width: 840, height: 226 })
      await page.addStyleTag({
        content: 'body{background:#0e0e0e;display:grid;height:100%;place-items:center} svg{width:660px;}',
      })
      await page.screenshot({ path: 'brand/preview.png' })
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await expect(page).toHaveTitle('Untitled part — BloodForm')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('File').click()
  await button('Appearance').click()
  await button('Dark').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await button('Home').click()
  await page.mouse.move(360, 12)
  await expect(page.locator('#home-screen canvas[data-sample]')).toHaveCount(6)
  await page.waitForFunction(() =>
    [...document.querySelectorAll<HTMLCanvasElement>('#home-screen canvas[data-sample]')].every(
      (canvas) => canvas.width === canvas.clientWidth * 2 && canvas.height === canvas.clientHeight * 2,
    ),
  )
  await page.screenshot({ path: 'docs/home.png', animations: 'disabled' })
  await button('Home').click()
  await page.mouse.move(360, 12)
  await expect(page.locator('.datum.principal')).toHaveCount(3)
  await expect(page.locator('.world-origin text')).toHaveText(['X', 'Y', 'Z'])
  await expect(page.locator('#triad')).toHaveCount(0)
  await expect(page.locator('#coords')).toHaveText('X 0.00 Y 0.00 Z 0.00')
  await page.screenshot({ path: 'docs/planes.png', animations: 'disabled' })
  await page.getByRole('tab', { name: 'Insert' }).click()
  await page.mouse.move(360, 12)
  await page.locator('header').screenshot({ path: 'docs/insert.png', animations: 'disabled' })
  await page.getByRole('tab', { name: 'Model' }).click()
  await page.locator('.planes [data-act=plane]').click()
  await button('Sketch').click()
  await button('Normal to').click()
  await button('Rectangle').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  const { x, y } = await page.locator('#guides').evaluate((node) => {
    const box = node.querySelector('.world-origin .zero')!.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })
  await page.mouse.click(x + 3, y - 2)
  await expect(page.locator('.sketch-anchor')).toBeVisible()
  await page.mouse.move(x + 344, y - 172)
  await expect(page.locator('.preview')).toBeVisible()
  await page.screenshot({ path: 'docs/sketch.png', animations: 'disabled' })
  await page.keyboard.press('Escape')
  await openProject(page, housing())
  await expect(page.locator('#tree .row')).toHaveCount(8)
  await expect(page.locator('#parts .count')).toHaveText('1')
  await page.mouse.move(360, 12)
  await expect(page.locator('#toast')).toBeHidden()
  await page.screenshot({ path: 'docs/BloodForm.png', animations: 'disabled' })
  await button('File').click()
  await button('Appearance').click()
  await button('Light').click()
  await openProject(page, extrusion())
  await button('Extrude 1').dblclick()
  await expect(page.getByRole('spinbutton', { name: 'Depth' })).toHaveValue('2.00')
  await page.mouse.move(360, 12)
  await page.screenshot({ path: 'docs/extrude.png', animations: 'disabled' })
  await page.keyboard.press('Escape')
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  const canvas = (await page.locator('#work').boundingBox())!
  await page.mouse.click(canvas.x + canvas.width / 2 + 65, canvas.y + canvas.height / 2 + 36)
  await button('Pocket').click()
  await button('Center rectangle').click()
  const origin = (await page.locator('.face-center').boundingBox())!
  const cx = origin.x + origin.width / 2
  const cy = origin.y + origin.height / 2
  await page.mouse.click(cx, cy)
  await page.mouse.click(cx + 112, cy + 61)
  await button('Accept').click()
  await expect(page.locator('#tools .active')).toHaveText('Pocket')
  await expect(page.locator('#view-name')).toHaveText('Isometric')
  await page.mouse.move(360, 12)
  await page.screenshot({ path: 'docs/pocket.png', animations: 'disabled' })

  // Show the project strip with both types of document in a clean session.
  const studio = await browser.newPage({ viewport: { width: 1536, height: 864 } })
  await studio.context().setOffline(true)
  await studio.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  for (let i = 0; i < 3; i++) await studio.locator('footer [data-act=add-studio]').click()
  await studio.locator('[data-act=home-screen]').click()
  await studio.locator('[data-act=home-new-assembly]').click()
  await studio.getByRole('tab', { name: 'Part Studio 4' }).click()
  await studio.mouse.move(360, 12)
  await studio.locator('footer').screenshot({ path: 'docs/projects.png', animations: 'disabled' })
} finally {
  await browser.close()
}
