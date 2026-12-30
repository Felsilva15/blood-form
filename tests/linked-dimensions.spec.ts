import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const command = async (page: Page, name: string) => {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await page.locator('#results').getByRole('button', { name, exact: true }).click({ timeout: 3500 })
}
const example = async (id: number) => {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  return readProject(new TextDecoder().decode(gallery.read(id, 3)))
}
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('Mixed-unit project survives a cyclic draft, invalid units, undo and reopening offline', async ({
  page,
}) => {
  await openProject(page, await example(462))
  const details = page.locator('#details')
  await expect(details).toContainText('2.26 cm³')
  const before = await stored(page)
  await button(page, 'Ramp slope').dblclick()
  await expect(page.getByRole('spinbutton', { name: 'Projected angle' })).toHaveAttribute('readonly', '')
  await page.keyboard.press('Escape')
  await button(page, 'Ramp slope').click()
  await command(page, 'Parameters')
  const input = page.getByLabel('Expressions')
  const feedback = page.locator('#parameter-feedback')
  await expect(feedback).toContainText('30.0000°')
  for (const draft of ['let a = b\nlet b = a\nangle = a', 'angle = 1 in', 'angle = rise + 45deg']) {
    await input.fill(draft)
    await button(page, 'Apply').click()
    await expect(feedback).toContainText('Invalid parameter expression')
    await expect(details).toContainText('2.26 cm³')
    expect(await stored(page)).toBe(before)
  }
  await input.fill('angle = 0 deg')
  await button(page, 'Apply').click()
  await expect(details).toContainText('1.52 cm³')
  await page.keyboard.press('Control+z')
  await expect(details).toContainText('2.26 cm³')
  await page.keyboard.press('Control+Shift+z')
  await expect(details).toContainText('1.52 cm³')
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await file.path(), 'utf8'))
  expect(saved.features[3]).toMatchObject({ angle: 0, parameters: 'angle = 0 deg', sketch_link: 10 })
  expect(saved.features[4].depth).toBeCloseTo(6.35, 6)
  await page.reload()
  await expect(details).toContainText('1.52 cm³')
  await button(page, 'Heel offset').dblclick()
  await expect(page.getByRole('spinbutton', { name: 'Signed offset' })).toHaveValue('1.00')
})

test('Contradictory tangencies disable acceptance and cancellation restores the previous solid', async ({
  page,
}) => {
  await openProject(page, await example(463))
  const before = await stored(page)
  const accept = button(page, 'Accept')
  const select = page.getByLabel('Link relation', { exact: true })
  await button(page, 'Ring contact').click()
  await command(page, 'Link sketch geometry')
  await select.selectOption({ label: 'Tangent right' })
  await page.getByLabel('Target edge', { exact: true }).selectOption('3')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#properties')).toContainText('conflict')
  await button(page, 'Cancel (Esc)').click()
  expect(await stored(page)).toBe(before)
  await button(page, 'Ring contact').dblclick()
  await expect(select).toHaveValue('11')
  await select.selectOption({ label: 'Tangent right' })
  await accept.click()
  await expect(page.locator('#details')).toContainText('0.2 cm³')
  await page.reload()
  expect(readProject(await stored(page)).features[2].sketch_link).toBe(12)
})

test('Create signed projected links in the original sketch inspector', async ({ page }) => {
  const doc = await example(462)
  doc.features = doc.features.slice(0, 2)
  await openProject(page, doc)
  const select = page.getByLabel('Link relation', { exact: true })
  const accept = button(page, 'Accept')
  await button(page, 'Ramp outline').click()
  await command(page, 'Link sketch geometry')
  await select.selectOption({ label: 'Vertex offset from line' })
  await page.getByLabel('Target vertex', { exact: true }).selectOption('4')
  await page.getByRole('spinbutton', { name: 'Signed offset' }).fill('1')
  await accept.click()
  await button(page, 'Sketch link 1').click()
  await command(page, 'Link sketch geometry')
  await select.selectOption({ label: 'Angle between edges' })
  await page.getByLabel('Source edge', { exact: true }).selectOption('3')
  await page.getByLabel('Target edge', { exact: true }).selectOption('3')
  await page.getByRole('spinbutton', { name: 'Projected angle' }).fill('30')
  await accept.click()
  const saved = readProject(await stored(page))
  expect(saved.features[2]).toMatchObject({ sketch_link: 9, sketch_offset: 1, guide_edge: 4, link_edge: 1 })
  expect(saved.features[3]).toMatchObject({ sketch_link: 10, angle: 30, guide_edge: 3, link_edge: 3 })
})
