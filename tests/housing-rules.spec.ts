import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'
import { extrusion } from './fixtures.ts'
import { openProject } from './open-project.ts'
import { pickPoint } from './fixture-picks.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
async function command(page: Page, name: string) {
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill(name)
  await button(page, name).click()
}
async function save(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  return readProject(await readFile(await file.path(), 'utf8'))
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('Molded housing uses the selected face and linked rule, validates the fit and reopens offline', async ({
  page,
}) => {
  await openProject(page, extrusion())
  await command(page, 'Molded housing')
  await expect(page.locator('#toast')).toContainText('one planar face')
  await command(page, 'Plastic rule')
  await field(page, 'Wall thickness').fill('2')
  await field(page, 'Side clearance').fill('0.5')
  const accept = button(page, 'Accept')
  await accept.click()
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await command(page, 'Molded housing')
  const link = page.getByRole('combobox', { name: 'Plastic rule' })
  await expect(link).toHaveValue('3')
  await expect(field(page, 'Wall thickness')).toHaveCount(0)
  await field(page, 'Beam width').fill('35')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('corner posts')
  await field(page, 'Beam width').fill('8')
  await field(page, 'Pilot diameter').fill('4')
  await accept.click()
  const rows = page.locator('#tree .row')
  await expect(rows.last()).toContainText('Molded housing 1')
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(3)
  await page.keyboard.press('Control+Shift+z')
  await expect(rows).toHaveCount(4)
  const doc = await save(page)
  expect(doc.features[3]).toMatchObject({
    shell_kind: 27,
    open_face: 5,
    reference: 2,
    face: 1,
    reference_b: 3,
    width: 4,
    length: 8,
  })
  await page.reload()
  await rows.last().dblclick()
  await expect(link).toHaveValue('3')
  await link.selectOption('0')
  await field(page, 'Wall thickness').fill('2.5')
  await field(page, 'Side clearance').fill('0.3')
  await accept.click()
  expect((await save(page)).features[3]).toMatchObject({ reference_b: 0, thickness: 2.5, second: 0.3 })
})

test('Monitor housing resizes from its floor and cancels a wall rule that would collapse the ribs', async ({
  page,
}) => {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const gallery = await galleryKernel(wasm)
  const cad = await startEngine(wasm)
  const decode = new TextDecoder()
  let i = gallery.count - 1
  while (i >= 0 && JSON.parse(decode.decode(gallery.read(i, 0))).title !== 'Monitor housing') i--
  expect(i).toBeGreaterThanOrEqual(0)
  const source = readProject(decode.decode(gallery.read(i, 3)))
  await openProject(page, source)
  const rows = page.locator('#tree .row')
  const accept = button(page, 'Accept')
  await rows.first().dblclick()
  const length = page.locator('#properties input[data-key="length"]')
  await length.fill('18')
  await expect(accept).toBeDisabled()
  await length.fill('38')
  await accept.click()
  const resized = await save(page)
  expect(resized.features[0].length).toBe(38)
  const boss = (features: typeof source.features) =>
    [...cad.build(features)!.frames.values()].find((frame) => frame.face?.code === 21)!
  expect(boss(resized.features).origin[1]).toBeCloseTo(12.1, 5)
  await rows.nth(1).dblclick()
  await field(page, 'Draft').fill('8')
  await expect(accept).toBeDisabled()
  await page.keyboard.press('Escape')
  expect((await save(page)).features[1].draft).toBe(1)
  await rows.nth(1).dblclick()
  await field(page, 'Side clearance').fill('0.8')
  await accept.click()
  await page.reload()
  await expect(rows).toHaveCount(3)
  const changed = await save(page)
  expect(changed.features[1].second).toBe(0.8)
  expect(boss(changed.features).origin[1]).toBeCloseTo(11.7, 5)
})
