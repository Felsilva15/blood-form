import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

for (const kind of ['sphere', 'torus']) {
  test('open, edit and save the diameter of a rotated ' + kind + ' from STEP offline', async ({ page }) => {
    const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
    const rows =
      kind === 'sphere'
        ? [feature({ shape: 7, width: 16, x: 6, y: -8, z: -1 })]
        : [
            feature({ sketch: true, shape: 1, width: 6, support: 1, x: 21, y: 4 }),
            feature({ profile: 1, form: 1, axis_x: 2, z: 3 }),
          ]
    const bytes = engine.step(
      engine.build([
        ...rows,
        feature({ transform: 1, dir_x: 2, dir_y: -3, dir_z: 4, angle: 45, x: 13, y: 8, z: -6 }),
      ])!,
    )
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    await page
      .locator('#open')
      .setInputFiles({ name: kind + '.step', mimeType: 'model/step', buffer: Buffer.from(bytes) })
    await expect(page.locator('#doc-name')).toHaveText('Imported part')
    const tree = page.locator('#tree .row')
    await expect(tree).toHaveCount(3)
    await tree.nth(1).dblclick()
    await page.getByRole('spinbutton', { name: 'Diameter', exact: true }).fill('10')
    await page.getByRole('button', { name: 'Accept', exact: true }).click()
    await page.reload()
    await expect(tree).toHaveCount(3)
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    const doc = readProject(await readFile(await file.path(), 'utf8'))
    expect(doc.features[1].width).toBe(10)
    expect(doc.features[2][kind === 'sphere' ? 'transform' : 'form']).toBe(kind === 'sphere' ? 4 : 1)
    const expected = kind === 'sphere' ? (4 * Math.PI * 125) / 3 : 2 * Math.PI ** 2 * 19 * 25
    expect(engine.build(doc.features)!.analytic!.volume).toBeCloseTo(expected, 6)
  })
}

test('a placed hollow sphere keeps its STEP cavity when the wall changes offline', async ({ page }) => {
  const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const sphere = feature({ shape: 7, width: 30, z: -15 })
  const wall = feature({ shell_kind: 4, thickness: 3 })
  const pose = feature({ transform: 1, dir_x: 2, dir_y: -3, dir_z: 4, angle: 45, x: 13, y: 8, z: -6 })
  const bytes = engine.step(engine.build([sphere, wall, pose])!)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'shell.step', mimeType: 'model/step', buffer: Buffer.from(bytes) })
  const tree = page.locator('#tree .row')
  await expect(tree).toHaveCount(4)
  await tree.nth(2).dblclick()
  await page.getByRole('spinbutton', { name: 'Thickness', exact: true }).fill('4')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await page.reload()
  await expect(tree).toHaveCount(4)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[2].thickness).toBe(4)
  const recovered = engine.build(doc.features)!
  expect(recovered.topology.voids).toBe(1)
  expect(recovered.analytic!.volume).toBeCloseTo((4 * Math.PI * (15 ** 3 - 11 ** 3)) / 3, 6)
})
