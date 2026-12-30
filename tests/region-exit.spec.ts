import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const saved = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))

async function load(page: Page, id: number, name: string) {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const gallery = await galleryKernel(wasm)
  const doc = readProject(new TextDecoder().decode(gallery.read(id, 3)))
  expect(doc.name).toBe(name)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  return startEngine(wasm)
}

async function command(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
  await expect(dialog(page)).toBeVisible()
}
async function width(page: Page, sketch: string, value: number) {
  await button(page, sketch).dblclick()
  await page.getByRole('spinbutton', { name: 'Width', exact: true }).fill(String(value))
  await button(page, 'Accept').click()
}
async function move(page: Page, step: number, after: number) {
  await command(page, 'Move features')
  const steps = dialog(page).locator('[data-key=step]')
  for (let i = 0; i < 6; i++) await steps.nth(i).selectOption(i + 1 === step ? String(step) : '')
  await dialog(page).getByLabel('Place after').selectOption(String(after))
  await dialog(page).getByRole('button', { name: 'Move', exact: true }).click()
  await expect(dialog(page)).toBeHidden()
}
async function reopen(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const buffer = await readFile(await file.path())
  const doc = readProject(buffer.toString('utf8'))
  expect(doc.features).toEqual((await saved(page)).features)
  await page.locator('footer [data-act=add-studio]').click()
  await page
    .locator('#open')
    .setInputFiles({ name: file.suggestedFilename(), mimeType: 'application/octet-stream', buffer })
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  const current = await saved(page)
  expect(current.features).toEqual(doc.features)
  return current.features
}

test('Twin aperture mask resizes in the editor without losing either through opening', async ({ page }) => {
  const kernel = await load(page, 444, 'Twin aperture mask')
  await command(page, 'Body targets')
  await expect(dialog(page).locator('.stat b')).toHaveText('4,560.0000 mm³')
  await button(page, 'Cancel').click()
  await width(page, 'Outline', 48)
  await command(page, 'Body targets')
  await expect(dialog(page).locator('.stat b')).toHaveText('5,520.0000 mm³')
  await button(page, 'Cancel').click()
  const rows = await reopen(page)
  expect(rows[0].width).toBe(48)
  expect(rows[3].profiles).toEqual([1, 2, 3])
  expect(rows[4].profile).toBe(4)
  const part = kernel.build(rows)!
  expect(part.topology).toMatchObject({ shells: 1, euler: -2 })
  expect(part.volume).toBeCloseTo((48 * 24 - 2 * 4 * 6) * 5, 6)
})

test('Split fixture jaws keep their IDs, contour references and individual volumes across two history moves and a file reopen', async ({
  page,
}) => {
  const kernel = await load(page, 445, 'Split fixture jaws')
  async function volumes(left: string) {
    await command(page, 'Body targets')
    const stat = dialog(page).locator('.stat')
    await expect(stat.filter({ hasText: 'Body 11 · Left jaw' }).locator('b')).toHaveText(left + ' mm³')
    await expect(stat.filter({ hasText: 'Body 22 · Right jaw' }).locator('b')).toHaveText('3,400.0000 mm³')
    await button(page, 'Cancel').click()
  }
  await volumes('2,400.0000')
  await width(page, 'Left outline', 24)
  await volumes('2,880.0000')
  await move(page, 4, 6)
  await move(page, 1, 2)
  await page.keyboard.press('Control+z')
  expect((await saved(page)).features[2].profiles).toEqual([1, 2])
  await page.keyboard.press('Control+Shift+z')
  const rows = await reopen(page)
  expect(rows[2].profiles).toEqual([2, 1])
  expect(rows[3]).toMatchObject({ name: 'Right jaw', body_id: 22, profile: 3, profiles: [1] })
  expect(rows[4]).toMatchObject({ name: 'Pin slot', target_body: 22, cut: true, through: true })
  expect(rows[5]).toMatchObject({ name: 'Left jaw', body_id: 11, profile: 3, profiles: [2] })
  await volumes('2,880.0000')
  const report = kernel.bodyReport(rows)
  expect(report.map(({ id }) => id)).toEqual([22, 11])
  expect(report[0].volume).toBeCloseTo((18 * 20 - 4 * 5) * 10, 6)
  expect(report[1].volume).toBeCloseTo(24 * 20 * 6, 6)
})
