import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('Twin roller carriage retains installed names, shared trucks and poses through a STEP deck edit', async ({
  page,
}) => {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const gallery = await galleryKernel(wasm)
  const engine = await startEngine(wasm)
  const doc = readProject(new TextDecoder().decode(gallery.read(320, 3)))
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  const command = async (name: string) => {
    await btn('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await btn(name).click()
  }
  const stored = async () => readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  const [file] = await Promise.all([page.waitForEvent('download'), command('Export STEP assembly')])
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), command('Open STEP assembly')])
  await chooser.setFiles({ name: 'Carriage.stp', mimeType: 'model/step', buffer: await readFile(await file.path()) })
  await expect(page.locator('#doc-name')).toHaveText('Twin roller carriage')
  const imported = await stored()
  expect(imported.components![1].name).toBe('Truck')
  expect(imported.components![1].components![1].name).toBe('Roller')
  expect(imported.instances.map((x) => x.component)).toEqual([1, 2, 2])
  for (const [index, [x, z, angle]] of [[0, 17, 0], [-29, 5, 0], [29, 5, 180]].entries()) {
    const pose = imported.instances[index]
    expect(pose.x).toBeCloseTo(x)
    expect(pose.z).toBeCloseTo(z)
    expect(pose.angle).toBeCloseTo(angle)
  }
  await btn('Part 1 <1>').click()
  await command('Open component in Part Studio')
  await page.locator('#tree .row').last().dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('6')
  await btn('Accept').click()
  await page.getByRole('tab', { name: doc.name, exact: true }).click()
  await btn('Part 1 <1>').click()
  await command('Update component from tab')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption({ label: 'Part 1 · Tab 2' })
  await btn('Update all').click()
  const [saved] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const revised = readProject(await readFile(await saved.path(), 'utf8'))
  expect(revised.instances).toEqual(imported.instances)
  expect(revised.components![0].features.at(-1)!.depth).toBe(6)
  const volume = (model: typeof revised) => {
    const part = engine.build(model.features, model.instances, model.components)!
    expect(part.topology.shells).toBe(7)
    return (part.analytic ?? part).volume
  }
  expect(volume(revised) - volume(imported)).toBeCloseTo(90 * 26 * 2, 6)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  expect((await stored()).components).toEqual(revised.components)
})
