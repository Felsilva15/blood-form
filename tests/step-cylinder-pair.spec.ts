import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { feature, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

test('a tilted crescent keeps the tool diameter and subtractive sense when edited offline', async ({
  page,
}) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const first = feature({ shape: 1, width: 20, depth: 14 })
  const tool = feature({ shape: 1, width: 16, depth: 14, x: 10, cut: true, through: true })
  const pose = feature({ transform: 1, dir_x: 2, dir_y: 3, angle: 75, x: 6, z: 4 })
  const step = cad.step(cad.build([first, tool, pose])!)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Crescent.step', mimeType: 'model/step', buffer: Buffer.from(step) })
  const tree = page.locator('#tree .row')
  await tree.nth(1).dblclick()
  await page.getByRole('spinbutton', { name: 'Diameter', exact: true }).fill('17')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await page.reload()
  await expect(tree.nth(1)).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[1].width).toBe(17)
  expect(doc.features[1].cut).toBe(true)
  const expected = cad.build([first, { ...tool, width: 17 }, pose])!.analytic!
  const result = cad.build(doc.features)!.analytic!
  expect(result.volume).toBeCloseTo(expected.volume, 6)
  result.centroid.forEach((x, i) => expect(x).toBeCloseTo(expected.centroid[i], 6))
})

test('a reopened STEP crescent can edit one fillet without changing the opposite seam', async ({ page }) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const stock = feature({ shape: 1, width: 20, depth: 12 })
  const tool = feature({ shape: 1, width: 16, depth: 12, x: 10 })
  const make = (opposite: number) =>
    cad.combine([stock], [tool], 'cut', { kind: 'fillet', distance: 0.5, opposite })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Roll.step', mimeType: 'model/step', buffer: Buffer.from(cad.step(make(1.5))) })
  const row = page.locator('#tree .row').nth(1)
  await row.dblclick()
  await expect(page.getByLabel('Seam finish', { exact: true })).toHaveValue('3')
  await page.getByRole('spinbutton', { name: 'Opposite radius', exact: true }).fill('1')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await page.reload()
  await expect(row).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[1]).toMatchObject({ seam_kind: 1, seam_size: 0.5, seam_opposite: 1, cut: true })
  expect(cad.build(doc.features)!.analytic!.volume).toBeCloseTo(make(1).analytic!.volume, 6)
})
