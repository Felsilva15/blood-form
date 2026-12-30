import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { feature, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
const p = (x: number, y: number) => ({ x, y, z: 0 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const current = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
const open = (page: Page, data: Uint8Array) =>
  page
    .locator('#open')
    .setInputFiles({ name: 'guide.DXF', mimeType: 'application/dxf', buffer: Buffer.from(data) })
const choose = async (page: Page, name: string) => {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 3000 })
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('File Open recovers an inclined major arc, exports a guide and supports a path plane', async ({
  page,
}) => {
  const fs = [
    feature({ datum: 5, dir_y: 0.6, dir_z: 0.8, y: 3, z: 4 }),
    feature({ datum: 40, reference: 1, rail: [p(18, 0), p(-18, 0), p(0, -18)] }),
  ]
  await open(page, cad.curveDxf(fs, 1))
  await expect(button(page, 'Imported plane')).toBeVisible()
  const sketch = button(page, 'Imported sketch')
  await sketch.dblclick()
  await expect(page.getByLabel('Sketch plane', { exact: true })).toHaveValue('1')
  await button(page, 'Reverse').click()
  await button(page, 'Accept').click()
  await page.reload()
  await sketch.click()
  const download = page.waitForEvent('download')
  await choose(page, 'Export curve DXF')
  const data = await readFile(await (await download).path())
  const copy = readProject(cad.importDxf(data))
  const path = cad.curvePaths(copy.features)[0].vertices
  expect(path.length).toBe(49 * 3)
  expect(path[1]).toBeCloseTo(3 - 0.8 * 18)
  expect(path[2]).toBeCloseTo(4 + 0.6 * 18)
  await choose(page, 'Plane along path')
  await button(page, 'Accept').click()
  await expect(page.locator('#tree .row')).toHaveCount(3)
  const project = await current(page)
  expect(project.features.at(-1)).toMatchObject({ datum: 36, reference: 2 })
  await open(page, Buffer.from(data.toString().replace('AcDbArc', 'AcDbEllipse')))
  await expect(page.locator('#toast')).toContainText('DXF')
  expect(await current(page)).toEqual(project)
})

test('File Open retains editable spline controls and an inch polyline through reload', async ({ page }) => {
  const fs = [feature({ datum: 41, rail: [p(0, 0), p(4, 8), p(16, 8), p(20, 0)] })]
  await open(page, cad.curveDxf(fs, 0))
  await button(page, 'Imported sketch').dblclick()
  await page.getByLabel('Control 1 Y').fill('13')
  await button(page, 'Accept').click()
  await page.reload()
  expect((await current(page)).features[0].rail[1].y).toBe(13)
  const inch =
    '0 SECTION 2 HEADER 9 $INSUNITS 70 1 0 ENDSEC 0 SECTION 2 ENTITIES 0 LWPOLYLINE 70 0 90 3 10 0 20 0 10 2 20 0 10 2 20 1 0 ENDSEC 0 EOF'
  await open(page, Buffer.from(inch.replaceAll(' ', '\n')))
  await expect.poll(async () => (await current(page)).features[0].datum).toBe(39)
  await button(page, 'Imported sketch').dblclick()
  await expect(page.getByLabel('End X', { exact: true })).toHaveValue('50.8')
  await button(page, 'Remove Point 2').click()
  await button(page, 'Accept').click()
  await page.reload()
  const line = (await current(page)).features
  expect(line[0].rail).toHaveLength(2)
  expect(new TextDecoder().decode(cad.curveDxf(line, 0))).toContain('0\nLINE\n')
})
