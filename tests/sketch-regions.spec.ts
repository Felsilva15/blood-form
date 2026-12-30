import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'
import { startEngine } from '../src/engine.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Window fixture',
    extrusion_unit: 'mm',
    features: [
      feature({ name: 'Left', sketch: true, width: 40, length: 24 }),
      feature({ name: 'Opening A', sketch: true, x: -10, width: 4, length: 6 }),
      feature({ name: 'Opening B', sketch: true, x: 10, width: 4, length: 6 }),
      feature({ name: 'Right', sketch: true, x: 50, width: 12, length: 12 }),
      feature({ name: 'Contact', sketch: true, x: 30, width: 20, length: 10 }),
    ],
  })
  await button(page, 'Search commands').click()
  await page.getByLabel('Search tools').fill('Sketch regions')
  await button(page, 'Sketch regions').click()
})
test('a grouped sketch excludes holes from region selection, edits and reopens offline', async ({ page }) => {
  for (const name of ['Left', 'Opening A', 'Opening B', 'Right'])
    await page.getByLabel('Include ' + name, { exact: true }).selectOption({ label: 'Include' })
  await page.getByLabel('Sketch name').fill('Compound blank')
  await button(page, 'Create').click()
  await expect(button(page, 'Compound blank')).toBeVisible()
  await button(page, 'Extrude').click()
  const region = page.getByLabel('Extrude region')
  await expect(region.locator('option')).toHaveText(['All regions', 'Left', 'Right'])
  await region.selectOption({ label: 'Left' })
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('5')
  await button(page, 'Accept').click()
  const rows = (await stored(page)).features
  expect(rows[5].profiles).toEqual([1, 2, 3, 4])
  expect(rows[6]).toMatchObject({ profile: 6, profiles: [1], depth: 5 })
  const engine = await startEngine(await readFile('src/bloodform.wasm'))
  expect(engine.build(rows)!.volume).toBeCloseTo(4560, 4)
  await page.keyboard.press('Control+z')
  await expect(button(page, 'Extrude 1')).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(button(page, 'Extrude 1')).toBeVisible()
  await page.reload()
  await button(page, 'Compound blank').dblclick()
  await page.getByLabel('Include Opening B').selectOption('0')
  await button(page, 'Update').click()
  await expect(page.locator('#regions-form')).toBeHidden()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(engine.build(doc.features)!.volume).toBeCloseTo(4680, 4)
  await openProject(page, { ...doc, name: 'Reopened fixture' })
  await button(page, 'Extrude 1').dblclick()
  await expect(region).toHaveValue('1')
  await region.selectOption({ label: 'Right' })
  await button(page, 'Cancel (Esc)').click()
  expect((await stored(page)).features[6].profiles).toEqual([1])
})
test('touching boundaries keep the dialog open and leave the original project intact', async ({ page }) => {
  for (const name of ['Left', 'Contact'])
    await page.getByLabel('Include ' + name, { exact: true }).selectOption({ label: 'Include' })
  await button(page, 'Create').click()
  await expect(page.locator('#regions-form [role=alert]')).toContainText('touching')
  await button(page, 'Cancel').click()
  expect((await stored(page)).features).toHaveLength(5)
})
