import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))

for (const [id, command, volume] of [
  [448, 'Loft through sketches', 1792],
  [449, 'Reducer sweep', 3960],
] as const) {
  test(command + ' rebuilds an editable gallery project offline', async ({ page }) => {
    const wasm = await readFile(resolve('src/bloodform.wasm'))
    const gallery = await galleryKernel(wasm)
    const engine = await startEngine(wasm)
    const doc = readProject(new TextDecoder().decode(gallery.read(id, 3)))
    doc.features.pop()
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    await openProject(page, doc)
    await button(page, doc.features[0].name).click()
    await button(page, 'Search commands').click()
    await page.getByLabel('Search tools').fill(command)
    await button(page, command).click()
    const accept = button(page, 'Accept')
    await expect(accept).toBeEnabled()
    if (id === 449) {
      const scale = page.getByLabel('Station 1 scale', { exact: true })
      await scale.fill('0')
      await expect(accept).toBeDisabled()
      await scale.fill('0.5')
    }
    await accept.click()
    const result = await stored(page)
    expect(engine.build(result.features)!.volume).toBeCloseTo(volume, 5)
    await page.keyboard.press('Control+z')
    expect((await stored(page)).features).toHaveLength(doc.features.length)
    await page.keyboard.press('Control+Shift+z')
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    const reopened = readProject(await readFile(await download.path(), 'utf8'))
    expect(reopened.features).toEqual(result.features)
    await page.reload()
    await button(page, result.features.at(-1)!.name).dblclick()
    if (id === 449) await page.getByLabel('Station 2 scale', { exact: true }).fill('1.25')
    else await page.getByLabel('Section 2', { exact: true }).selectOption('1')
    await button(page, 'Cancel (Esc)').click()
    expect((await stored(page)).features).toEqual(result.features)
    if (id === 448) {
      // The tip sits 12 mm above its support. Insert another 12 mm plane
      // before it, then reattach the original sketch without changing its outline.
      await button(page, 'Plane').click()
      await page.getByLabel('Plane reference', { exact: true }).selectOption('0')
      await page.getByRole('spinbutton', { name: 'Offset', exact: true }).fill('12')
      await accept.click()
      for (let step = 0; step < 2; step++) {
        await button(page, 'Plane 1').click()
        await page.getByTitle('Move earlier').click()
      }
      await button(page, doc.features[1].name).dblclick()
      await page.getByLabel('Plane reference', { exact: true }).selectOption({ label: 'Plane 1' })
      await accept.click()
      const doubled = await stored(page)
      const loft = engine.build(doubled.features)!
      expect(loft.box.max[2] - loft.box.min[2]).toBeCloseTo(24, 6)
      expect(loft.volume).toBeCloseTo(3584, 5)
      expect(loft.topology.euler).toBe(2)
      await page.keyboard.press('Control+z')
      expect(engine.build((await stored(page)).features)!.volume).toBeCloseTo(volume, 5)
    }
    await button(page, doc.features[0].name).dblclick()
    await page.getByRole('spinbutton', { name: 'Width', exact: true }).fill(id === 448 ? '24' : '12')
    await accept.click()
    expect(engine.build((await stored(page)).features)!.volume).toBeCloseTo(id === 448 ? 2009.6 : 5940, 5)
  })
}
