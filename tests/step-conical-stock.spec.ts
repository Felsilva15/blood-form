import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

for (const kind of [2, 4])
  test(`open and edit a tilted STEP ${kind === 2 ? 'cup' : 'sealed frustum'}, preserve shell and placement on reload and re-export`, async ({
    page,
  }) => {
    const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
    const poses = [
      feature({ shape: 6, width: 36, length: 12, depth: 16 }),
      feature({ shell_kind: kind, open_face: kind === 2 ? 1 : 0, thickness: 2 }),
      feature({ transform: 1, dir_y: 1, dir_z: 0, angle: 43, x: 15 }),
    ]
    const bytes = cad.step(cad.build(poses)!)
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    await page
      .locator('#open')
      .setInputFiles({ name: 'Spout.step', mimeType: 'model/step', buffer: Buffer.from(bytes) })
    await expect(page.locator('#doc-name')).toHaveText('Imported part')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Frustum').dblclick()
    await page.getByRole('spinbutton', { name: 'Top diameter', exact: true }).fill('16')
    await button('Accept').click()
    await button(kind === 2 ? 'Shell 2' : 'Hollow 2').dblclick()
    await page.getByRole('spinbutton', { name: 'Thickness', exact: true }).fill('1.5')
    await button('Accept').click()
    await page.reload()
    await expect(page.locator('#loading')).toBeHidden()
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    const doc = readProject(await readFile(await file.path(), 'utf8'))
    expect(doc.features[0].length).toBe(16)
    expect(doc.features[1].thickness).toBe(1.5)
    const restored = readProject(cad.importStep(cad.step(cad.build(doc.features)!)))
    const actual = cad.build(restored.features)!.analytic!
    const expected = cad.build([
      { ...poses[0], length: 16 },
      { ...poses[1], thickness: 1.5 },
      poses[2],
    ])!.analytic!
    expect(actual.volume).toBeCloseTo(expected.volume, 6)
    actual.centroid.forEach((v, i) => expect(v).toBeCloseTo(expected.centroid[i], 6))
  })
