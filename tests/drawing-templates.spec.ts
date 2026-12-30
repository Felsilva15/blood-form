import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type DrawingSheet } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const library = 'bloodform:drawing-templates:1'
const plate = feature({ name: 'Plate', width: 40, length: 20, depth: 12 })
const sheet: DrawingSheet = {
  name: 'Fixture',
  revision: 'A',
  paper: 'A4',
  assembly: false,
  scale: 1,
  dimensions: true,
  hidden: false,
  views: [{ view: 'Top', x: 60, y: 143, scale: 1.5, note: 'Drill & clean' }],
}

function controls(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const open = async (name = 'Drawing templates') => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await expect(button(name)).toBeVisible()
    await button(name).click()
  }
  const save = async (name: string) => {
    await page.getByLabel('Template name').fill(name)
    await button('Save template').click()
  }
  const stored = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const raw = () => page.evaluate((key) => localStorage.getItem(key), library)
  return { button, open, save, stored, raw, error: page.locator('dialog [role=alert]').first() }
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('a local drawing template creates an independent named sheet in another project, regenerates the geometry, and can be deleted', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Source', features: [plate], drawing_sheets: [sheet] })
  const { open, button, save, raw, stored, error } = controls(page)
  const original = await stored()
  await open()
  await save('Jig & die')
  await expect(button('Apply Jig & die')).toBeVisible()
  expect(await stored()).toEqual(original)
  const first = await raw()
  await save(' jig & DIE ')
  await expect(error).toContainText('already')
  expect(await raw()).toEqual(first)
  await button('Close').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Source')
  await openProject(page, { ...empty(), name: 'Second plate', features: [{ ...plate, width: 52 }] })
  await open()
  await button('Apply Jig & die').click()
  await expect(page.getByLabel('Revision')).toHaveValue('')
  await page.getByLabel('Sheet name').fill('Setup')
  await page.getByLabel('Revision').fill('B')
  await button('Create sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const second = await stored()
  expect(second.drawing_sheets).toEqual([{ ...sheet, name: 'Setup', revision: 'B' }])
  await open('Drawing sheets')
  const file = page.waitForEvent('download')
  await button('Export Setup').click()
  const exported = await readFile(await (await file).path(), 'utf8')
  expect(exported).toContain('\n1\n52\n')
  expect(exported).toContain('\n1\nREV B\n')
  expect(exported).toContain('Drill & clean')
  await open()
  await button('Apply Jig & die').click()
  await page.getByLabel('Sheet name').fill(' setup ')
  await button('Create sheet').click()
  await expect(error).toContainText('already')
  expect(await stored()).toEqual(second)
  await button('Cancel').click()
  await button('Delete Jig & die').click()
  await button('Cancel').click()
  expect(await raw()).toEqual(first)
  await button('Delete Jig & die').click()
  await button('Delete template').click()
  await expect(button('Apply Jig & die')).toHaveCount(0)
  expect(await stored()).toEqual(second)
  await button('Close').click()
  await page.keyboard.press('Control+z')
  expect((await stored()).drawing_sheets).toBeUndefined()
})

test('part and assembly templates stay separate and incompatible geometry or concurrent edits leave previous data intact', async ({
  page,
}) => {
  const assembly = {
    ...sheet,
    assembly: true,
    scale: 0.5,
    views: undefined,
    section: { axis: 1, percent: 25 },
  }
  const source = {
    ...empty(),
    name: 'Fixture set',
    features: [plate],
    instances: [{ x: 0, y: 0, z: 0, angle: 0 }],
    drawing_sheets: [assembly, { ...sheet, views: undefined }],
  }
  const { open, button, save, stored, raw, error } = controls(page)
  await openProject(page, source)
  await open()
  await save('Tooling')
  await button('Close').click()
  await switchWorkspace(page, 'Assemble')
  await open()
  await expect(button('Apply Tooling')).toHaveCount(0)
  await save('Pair')
  await button('Apply Pair').click()
  await button('Create sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await stored()).drawing_sheets?.[2]).toEqual({ ...assembly, name: 'Pair', revision: '' })
  const both = await raw()
  await openProject(page, { ...empty(), name: 'Wide', features: [{ ...plate, width: 450 }] })
  await open()
  await expect(button('Apply Pair')).toHaveCount(0)
  await button('Apply Tooling').click()
  await button('Create sheet').click()
  await expect(error).toContainText('fit')
  expect((await stored()).drawing_sheets).toBeUndefined()
  expect(await raw()).toEqual(both)
  await button('Cancel').click()
  await button('Delete Tooling').click()
  await page.evaluate((key) => localStorage.removeItem(key), library)
  await button('Delete template').click()
  await expect(error).toContainText('changed')
  expect(await raw()).toBeNull()
})

test('a damaged library or a feature reference from storage cannot be adopted by an unrelated model', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Fresh', features: [plate] })
  const { open, raw, stored } = controls(page)
  const original = await stored()
  const linked = { ...sheet, annotation: { axis: 3, from: 1, to: 0, upper: 0, lower: 0 } }
  for (const text of ['{', JSON.stringify([linked])]) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [library, text])
    await open()
    await expect(page.locator('#toast')).toContainText('Cannot read the drawing templates')
    await expect(page.getByRole('dialog')).toBeHidden()
    expect(await raw()).toEqual(text)
    expect(await stored()).toEqual(original)
  }
})
