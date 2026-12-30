import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { feature, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

test('STEP corner blends keep a shared editable radius and block dimensions offline', async ({ page }) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const stock = feature({ width: 24, length: 16, depth: 12 })
  const fillet = feature({ dress: 1, edge: 300, reference: 1, radius: 3 })
  const pose = feature({ transform: 1, dir_x: 2, dir_y: 3, angle: 75, x: 6, z: 4 })
  const step = cad.step(cad.build([stock, fillet, pose])!)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Pad.step', mimeType: 'model/step', buffer: Buffer.from(step) })
  const rows = page.locator('#tree .row')
  for (const [index, name, value] of [
    [0, 'Width', '28'],
    [1, 'Radius', '2'],
  ] as const) {
    await rows.nth(index).dblclick()
    await page.getByRole('spinbutton', { name, exact: true }).fill(value)
    await page.getByRole('button', { name: 'Accept', exact: true }).click()
  }
  await page.reload()
  await expect(rows.nth(1)).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[0].width).toBe(28)
  expect(doc.features[1]).toMatchObject({ dress: 1, edge: 300, reference: 1, radius: 2 })
  const expected = cad.build([{ ...stock, width: 28 }, { ...fillet, radius: 2 }, pose])!.analytic!
  const result = cad.build(doc.features)!.analytic!
  expect(result.volume).toBeCloseTo(expected.volume, 6)
  result.centroid.forEach((x, i) => expect(x).toBeCloseTo(expected.centroid[i], 6))
})
