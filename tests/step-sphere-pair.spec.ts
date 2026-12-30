import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

test('open a STEP lens offline and edit the cap separation before re-export', async ({ page }) => {
  const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const s = feature({ shape: 7, width: 20, z: -10 })
  const lens = engine.build([s, { ...s, x: 10, intersect: true }])!
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Glass.step', mimeType: 'model/step', buffer: Buffer.from(engine.step(lens)) })
  await page.getByRole('button', { name: 'Sphere intersection', exact: true }).dblclick()
  await page.getByText('Position', { exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Center X', exact: true }).fill('12')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[1].intersect).toBe(true)
  expect(doc.features[1].x).toBe(12)
  const reopened = readProject(engine.importStep(engine.step(engine.build(doc.features)!)))
  const measures = engine.build(reopened.features)!.analytic!
  expect(measures.volume).toBeCloseTo(2 * Math.PI * 16 * (10 - 4 / 3), 6)
  expect(measures.centroid[0]).toBeCloseTo(6, 6)
})

test('a saved STEP blend exposes the tool radius and editable seam without a separate source file', async ({
  page,
}) => {
  const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const s = feature({ shape: 7, width: 20, z: -10 })
  const lens = engine.combine([s], [{ ...s, x: 10 }], 'intersection', { kind: 'fillet', distance: 2 })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Lens.step', mimeType: 'model/step', buffer: Buffer.from(engine.step(lens)) })
  await page.getByRole('button', { name: 'Combine 2', exact: true }).dblclick()
  await expect(page.getByLabel('Seam finish', { exact: true })).toHaveValue('1')
  await page.getByRole('spinbutton', { name: 'Radius', exact: true }).fill('1')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[1].seam_size).toBe(1)
  expect(doc.features[1].operand?.features[0].width).toBe(20)
  const reopened = readProject(engine.importStep(engine.step(engine.build(doc.features)!)))
  const expected = engine.combine([s], [{ ...s, x: 10 }], 'intersection', { kind: 'fillet', distance: 1 })
  expect(engine.build(reopened.features)!.analytic!.area).toBeCloseTo(expected.analytic!.area, 6)
})
