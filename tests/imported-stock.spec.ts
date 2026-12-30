import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'

test('change the width and center of a faceted STEP, undo and reopen the saved geometry offline', async ({
  page,
}) => {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const engine = await startEngine(wasm)
  const gallery = await galleryKernel(wasm)
  const bytes = gallery.read(438, 1)
  const before = readProject(engine.importStep(bytes))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'marker.step', mimeType: 'model/step', buffer: Buffer.from(bytes) })
  const tree = page.locator('#tree .row')
  await expect(tree).toHaveCount(1)
  await tree.first().dblclick()
  const width = page.getByRole('spinbutton', { name: 'Width', exact: true })
  await width.fill('96')
  await page.getByRole('spinbutton', { name: 'Center Z', exact: true }).fill('30')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await page.keyboard.press('Control+z')
  await tree.first().dblclick()
  await expect(width).toHaveValue('48.00')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+Shift+z')
  await page.reload()
  await expect(tree).toHaveCount(1)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[0].facets).toEqual(before.features[0].facets)
  const after = engine.build(doc.features)!
  expect(after.volume).toBeCloseTo(27648, 6)
  expect(after.centroid[2]).toBeCloseTo(24, 6)
})
