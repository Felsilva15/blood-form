import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
const file = (data: string) => ({ name: 'cam.SVG', mimeType: 'image/svg+xml', buffer: Buffer.from(data) })
const cam =
  '<svg width="26mm" height="15mm" viewBox="-2 0 26 15"><path d="M0 0h24v12c-8 4-16 4-24 0A10 10 0 0 1 0 0Z"/></svg>'
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await expect(page.locator('#open')).toHaveAttribute('accept', /\.svg/)
})
test('Home opens SVG as editable links, exports the changed curves and extrudes the final sketch offline', async ({
  page,
}) => {
  const home = page.locator('#home-screen')
  if (!(await home.isVisible())) await page.locator('header [data-act=home-screen]').click()
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    home.locator('.home-nav [data-act=open]').click(),
  ])
  await chooser.setFiles(file(cam))
  await expect(home).toBeHidden()
  await expect(page.locator('#tree .row')).toHaveCount(3)
  const sketch = button(page, 'Imported sketch')
  await sketch.dblclick()
  const height = page.getByRole('spinbutton', { name: 'Arc height', exact: true })
  await expect(height).toHaveValue('2.00')
  await height.fill('3')
  await button(page, 'Accept').click()
  await page.reload()
  await sketch.click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Export profile SVG')
  const download = page.waitForEvent('download')
  await button(page, 'Export profile SVG').click()
  const vector = await readFile(await (await download).path())
  const reopened = readProject(cad.importSvg(vector))
  expect(reopened.features[1]).toMatchObject({ sketch_op: 6, guide_edge: 3 })
  expect(reopened.features[2].arc_height).toBeCloseTo(3)
  await button(page, 'Extrude').click()
  await page.getByLabel('Units', { exact: true }).selectOption('mm')
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('4')
  await button(page, 'Accept').click()
  const before = await saved(page)
  expect(before.features[3]).toMatchObject({ profile: 3, depth: 4 })
  expect(cad.build(before.features)!.volume).toBeGreaterThan(1409)
  await page
    .locator('#open')
    .setInputFiles(file(cam.replace('<path', '<script>document.body.remove()</script><path')))
  await expect(page.locator('#toast')).toContainText('SVG')
  expect(await saved(page)).toEqual(before)
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(4)
})
test('Open imports a cubic as an editable guide and its controls survive reload and DXF exchange', async ({
  page,
}) => {
  await page
    .locator('#open')
    .setInputFiles(
      file('<svg width="20mm" height="10mm" viewBox="0 0 20 10"><path d="M0 0C4 8 16 8 20 0"/></svg>'),
    )
  const sketch = button(page, 'Imported sketch')
  await sketch.dblclick()
  await page.getByLabel('Control 1 Y').fill('-12')
  await button(page, 'Accept').click()
  await page.reload()
  await sketch.click()
  const doc = await saved(page)
  expect(doc.features[0]).toMatchObject({ datum: 41 })
  expect(doc.features[0].rail[1].y).toBe(-12)
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Export curve DXF')
  const download = page.waitForEvent('download')
  await button(page, 'Export curve DXF').click()
  const reopened = readProject(cad.importDxf(await readFile(await (await download).path())))
  expect(reopened.features[0].rail).toEqual(doc.features[0].rail)
})
