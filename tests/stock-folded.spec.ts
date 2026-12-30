import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'

test('Recognize a STEP rail, cut the unfolded flange and refold with the chosen K-factor offline', async ({
  page,
}) => {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const gallery = await galleryKernel(wasm)
  const cad = await startEngine(wasm)
  const bytes = gallery.read(457, 1)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Rail.step', mimeType: 'model/step', buffer: Buffer.from(bytes) })
  await expect(page.locator('#tree .row')).toHaveCount(3)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await page.locator('#results').getByRole('button', { name, exact: true }).click({ timeout: 3500 })
  }
  const stored = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const before = await stored()
  await command('Recognize sheet metal')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Recognized folded stock')
  await expect(dialog).toContainText('estimate at K = 0.5')
  await expect(dialog).toContainText('Left bend')
  await expect(dialog).toContainText('Right bend')
  await button('Done').click()
  expect(await stored()).toBe(before)
  await command('Convert to sheet metal')
  await page.getByRole('combobox', { name: 'Bend edges' }).selectOption({ label: 'Existing bends' })
  await page.getByRole('spinbutton', { name: 'K-factor' }).fill('0.6')
  await expect(button('Accept')).toBeDisabled()
  await page.keyboard.press('Escape')
  expect(await stored()).toBe(before)
  await command('Convert to sheet metal')
  await page.getByRole('combobox', { name: 'Bend edges' }).selectOption({ label: 'Existing bends' })
  await expect(page.getByRole('spinbutton', { name: 'Inside radius' })).toHaveCount(0)
  await page.getByRole('spinbutton', { name: 'K-factor' }).fill('0.32')
  await button('Accept').click()
  expect(readProject(await stored()).features.at(-1)).toMatchObject({
    shell_kind: 33,
    open_face: 2,
    edge_fraction: 0.32,
  })
  const [download] = await Promise.all([page.waitForEvent('download'), command('Export bend table CSV')])
  const table = (await readFile(await download.path(), 'utf8')).trim().split('\r\n')
  expect(table).toHaveLength(3)
  const data = table[1].split(',')
  expect(+data[1]).toBeCloseTo(-105, 6)
  expect(+data[3]).toBeCloseTo(3.5, 6)
  expect(+data[5]).toBeCloseTo(0.32, 6)
  const width = 111 + (3.98 * 165 * Math.PI) / 180
  expect(+data[17]).toBeCloseTo(width, 6)
  await command('Unfold sheet')
  await button('Accept').click()
  const flat = readProject(await stored()).features.at(-1)!
  expect(flat).toMatchObject({ shell_kind: 31, reference: 4, hidden: false })
  await page.keyboard.press('Control+z')
  await expect(page.locator('#tree .row')).toHaveCount(4)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('#tree .row')).toHaveCount(5)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const bytesSaved = await readFile(await file.path())
  expect(readProject(bytesSaved.toString()).features.at(-1)).toEqual(flat)
  await page.reload()
  await button(flat.name).click()
  const [dxf] = await Promise.all([page.waitForEvent('download'), command('Export developed DXF')])
  expect(await readFile(await dxf.path(), 'utf8')).toMatch(/BEND_DOWN[\s\S]*BEND_UP/)
  await command('Refold sheet')
  expect(readProject(await stored()).features.at(-1)!.hidden).toBe(true)
  await page
    .locator('#open')
    .setInputFiles({ name: 'Recovered.bloodform', mimeType: 'application/octet-stream', buffer: bytesSaved })
  await expect.poll(async () => readProject(await stored()).features.at(-1)!.hidden).toBe(false)
  // The right flange begins past half the web and the 60° bend allowance.
  // Place a 5 × 8 through pocket 10 mm into that flange in the flat blank.
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await button('Top').click()
  await button('Sketch').click()
  await button('Rectangle').click()
  await page.mouse.click(620, 315)
  await page.mouse.click(720, 410)
  await field('Width').fill('5')
  await field('Length').fill('8')
  if (!(await field('Center X').isVisible())) await page.getByText('Position', { exact: true }).click()
  await field('Center X').fill(String(9 + 37 + (3.98 * Math.PI) / 3 + 10))
  await field('Center Y').fill('-6')
  await button('Accept').click()
  await button('Pocket').click()
  await button('Through all').click()
  await button('Accept').click()
  await command('Refold sheet')
  await button('Accept').click()
  const folded = readProject(await stored()).features
  expect(folded.at(-1)).toMatchObject({ shell_kind: 32, reference: 5, hidden: false })
  const rail = cad.build(folded)!
  expect(rail.volume).toBeCloseTo(cad.build(readProject(before).features)!.volume - 5 * 8 * 1.5, 5)
  expect(rail.topology.euler).toBe(0)
  const [developed] = await Promise.all([page.waitForEvent('download'), command('Export developed DXF')])
  const opening = (await readFile(await developed.path(), 'utf8')).split('LWPOLYLINE').at(-1)!
  const corners = [...opening.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g)]
  expect(corners).toHaveLength(4)
  expect(Math.min(...corners.map((c) => +c[1]))).toBeCloseTo(width - 13.5, 2)
  expect(Math.max(...corners.map((c) => +c[2]))).toBeCloseTo(47, 6)
  await command('Unfold sheet')
  const returned = readProject(await stored()).features
  expect(returned.at(-1)).toMatchObject({ shell_kind: 32, hidden: true })
  expect(cad.build(returned)!.volume).toBeCloseTo((86 * width - 5 * 8) * 1.5, 5)
  await command('Refold sheet')
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(folded.length)
  expect(readProject(await stored()).features).toEqual(folded)
})
