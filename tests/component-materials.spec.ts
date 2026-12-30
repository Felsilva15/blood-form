import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('assembly shading follows each occurrence’s material across gaps and source changes', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const features = [feature({ shape: 1, width: 10, depth: 12 })]
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  type Material = Project['material']
  const render = async (
    name: string,
    material: Material,
    finishes: Material[],
    left: number,
    right: number,
    appearance?: Material,
  ) => {
    await openProject(page, {
      ...empty(),
      name,
      material,
      start_in_assembly: true,
      features,
      components: finishes.map((material) => ({ name: material, material, features })),
      instances: [
        { ...origin, suppressed: true },
        { ...origin, component: left },
        { ...origin, component: right, x: 18, appearance },
      ],
    })
    // Count brass-colored pixels on either side. Comparing exact snapshots
    // would make unrelated grid and antialiasing differences matter.
    const image = await page.locator('#scene').screenshot()
    return page.evaluate(async (base64) => {
      const frame = new Image()
      frame.src = 'data:image/png;base64,' + base64
      await frame.decode()
      const canvas = document.createElement('canvas')
      const w = (canvas.width = frame.width)
      const h = (canvas.height = frame.height)
      const g = canvas.getContext('2d')!
      g.drawImage(frame, 0, 0)
      const pixels = g.getImageData(0, 0, w, h).data
      const brass = [0, 0]
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 100 && pixels[i + 2] < pixels[i] * 0.65) brass[(i / 4) % w < w / 2 ? 0 : 1]++
      }
      return brass.map((count) => count > 1000)
    }, image.toString('base64'))
  }
  expect(await render('Same source', 'Steel', [], 0, 0, 'Brass')).toEqual([false, true])
  expect(await render('Shared library', 'Steel', ['Brass'], 1, 1, 'Graphite')).toEqual([true, false])
  expect(await render('Mixed pair', 'Aluminum', ['Brass'], 1, 0)).toEqual([true, false])
  expect(await render('Changed pin', 'Aluminum', ['Graphite'], 1, 0)).toEqual([false, false])
  expect(await render('Swapped slots', 'Brass', ['Aluminum'], 1, 0)).toEqual([false, true])
  expect(await render('Embedded pair', 'Steel', ['Aluminum', 'Brass'], 2, 1)).toEqual([true, false])
})
