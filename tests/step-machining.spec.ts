import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

const stock = feature({ width: 54, length: 30, depth: 12 })
const pilot = feature({ shape: 1, cut: true, reference: 1, through: true, x: -15, width: 6 })
const recess = feature({
  shell_kind: 25,
  reference: 1,
  face: 1,
  open_face: 2,
  cut: true,
  offset_x: 15,
  width: 5,
  length: 11,
  depth: 9,
  angle: 90,
})
const wire = feature({
  sketch: true,
  shape: 4,
  width: 35,
  length: 25,
  path: [
    { x: 0, y: 0 },
    { x: 35, y: 0 },
    { x: 35, y: 25 },
    { x: 0, y: 25 },
  ],
})
const corners = feature({ profile: 1, depth: 5, corner_radii: [2, 4, 1, 3] })
const tilt = feature({ transform: 1, dir_y: 1, dir_z: 0, angle: 28 })
const cup = [
  feature({ shape: 1, width: 46, depth: 26 }),
  feature({ shape: 1, width: 30, cut: true, reference: 1, depth: 13 }),
  feature({ shape: 1, width: 18, cut: true, reverse: true, depth: 9 }),
]
for (const type of ['radiused', 'drilled', 'opposed sockets'])
  test('imported ' + type + ' STEP features reopen for direct edits offline', async ({ page }) => {
    const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
    const source =
      type === 'opposed sockets'
        ? cup
        : type === 'radiused'
          ? [wire, corners, tilt]
          : [stock, pilot, recess, tilt]
    const bytes = engine.step(engine.build(source)!)
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    await page
      .locator('#open')
      .setInputFiles({ name: 'manufactured.step', mimeType: 'model/step', buffer: Buffer.from(bytes) })
    await expect(page.locator('#doc-name')).toHaveText('Imported part')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
    if (type === 'radiused') {
      await page.locator('#tree .row').last().dblclick()
      await field('Corner 2').fill('3.5')
    } else if (type === 'opposed sockets') {
      await expect(page.locator('#tree .row')).toHaveCount(7)
      await page.locator('#tree .row').last().dblclick()
      await field('Depth').fill('10')
    } else {
      await button('Countersink 3').dblclick()
      await field('Included angle').fill('100')
    }
    await button('Accept').click()
    await page.reload()
    await expect(page.locator('#loading')).toBeHidden()
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    const doc = readProject(await readFile(await file.path(), 'utf8'))
    if (type === 'radiused') expect(doc.features.at(-1)!.corner_radii).toEqual([2, 3.5, 1, 3])
    else if (type === 'opposed sockets') {
      const cuts = doc.features.filter((f) => f.cut)
      expect(cuts).toHaveLength(2)
      expect(cuts[1].depth).toBe(10)
      expect(cuts[0].reverse).not.toBe(cuts[1].reverse)
      const volume =
        Math.PI *
        (23 ** 2 * 26 -
          cuts.reduce((v, cut) => v + (doc.features[cut.profile - 1].width / 2) ** 2 * cut.depth, 0))
      expect(engine.build(doc.features)!.analytic!.volume).toBeCloseTo(volume, 6)
    } else {
      expect(doc.features[2].angle).toBe(100)
      expect(doc.features[1].through).toBe(true)
    }
    expect(engine.build(doc.features)!.analytic).toBeTruthy()
  })
