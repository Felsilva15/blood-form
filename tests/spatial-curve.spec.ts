import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 3000 })
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('a helix previews winding, exports a world curve, and drives an editable sweep', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Spring',
    features: [feature({ name: 'Wire', sketch: true, width: 2, length: 2 })],
  })
  await choose(page, 'Helix')
  await page.getByLabel('Turns', { exact: true }).fill('4')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('Turns', { exact: true }).fill('1.25')
  await button(page, 'Reverse').click()
  await button(page, 'Accept').click()
  expect((await saved(page)).features[1].reverse).toBe(true)
  await expect(page.locator('.datum.construction path')).toHaveCount(1)
  await button(page, 'Helix 1').click()
  const grab = page.waitForEvent('download')
  await choose(page, 'Export curve DXF')
  const data = await readFile(await (await grab).path(), 'utf8')
  expect(data.match(/\bVERTEX\b/g)).toHaveLength(41)
  await button(page, 'Wire').click()
  await choose(page, 'Sweep on curve')
  await expect(page.getByLabel('Guide curve')).toHaveValue('2')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[2]).toMatchObject({ form: 4, profile: 1, reference_c: 2, rail: [] })
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(3)
  await button(page, 'Sweep on curve 1').dblclick()
  await expect(page.getByLabel('Guide curve')).toHaveValue('2')
  await page.keyboard.press('Escape')
  await button(page, 'Helix 1').dblclick()
  await page.getByLabel('Diameter', { exact: true }).fill('25')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[1]).toMatchObject({ datum: 22, turns: 1.25, width: 25, reverse: true })
  await expect(page.locator('.row.failed')).toHaveCount(0)
})

test('a cubic bridge references two datums and a spline retains three editable controls', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Guides',
    features: [feature({ name: 'First', datum: 3 }), feature({ name: 'Last', datum: 3, x: 30, z: 50 })],
  })
  await choose(page, 'Bridge curve')
  await page.getByLabel('Curve end').selectOption('1')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('Curve end').selectOption('2')
  await button(page, 'Accept').click()
  await choose(page, '3D spline')
  await page.getByLabel('Endpoint Z').fill('72')
  await button(page, 'Accept').click()
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(4)
  await button(page, '3D spline 1').dblclick()
  expect(Number(await page.getByLabel('Endpoint Z').inputValue())).toBe(72)
  expect((await saved(page)).features[2]).toMatchObject({ datum: 24, reference: 1, reference_b: 2 })
})

test('a sheet intersection links two active supports and survives a sweep', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Clip',
    features: [
      feature({ name: 'Long', sketch: true, width: 30, length: 10 }),
      feature({ name: 'Short', sketch: true, width: 24, length: 20, support: 1, x: 6 }),
      feature({ name: 'Web', datum: 21, reference: 1 }),
      feature({ name: 'Flange', datum: 21, reference: 2 }),
      feature({ name: 'Strip', sketch: true, width: 2, length: 2 }),
    ],
  })
  await choose(page, 'Intersection curve')
  await expect(page.getByLabel('First sheet')).toHaveValue('3')
  await page.getByLabel('Second sheet').selectOption('3')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('Second sheet').selectOption('4')
  await button(page, 'Accept').click()
  await button(page, 'Strip').click()
  await choose(page, 'Sweep on curve')
  await button(page, 'Accept').click()
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(7)
  expect((await saved(page)).features[6]).toMatchObject({ reference_c: 6, profile: 5 })
})

test('a wrapped sketch is a linked wire on a tube and exports a closed curve', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Develop',
    features: [
      feature({ name: 'Sleeve', shape: 8, width: 40, length: 30, depth: 60 }),
      feature({ name: 'Band outline', sketch: true, width: 30, length: 10 }),
    ],
  })
  await button(page, 'Band outline').click()
  await choose(page, 'Wrap curve')
  await page.getByLabel('Axial offset').fill('28')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('Axial offset').fill('4')
  await page.getByLabel('Seam angle').fill('165')
  await button(page, 'Accept').click()
  await page.reload()
  await button(page, 'Wrap curve 1').click()
  const grab = page.waitForEvent('download')
  await choose(page, 'Export curve DXF')
  expect(await readFile(await (await grab).path(), 'utf8')).toContain('70\n9\n')
  expect((await saved(page)).features[2]).toMatchObject({
    datum: 26,
    reference: 2,
    reference_b: 1,
    offset_y: 4,
    angle: 165,
  })
})

test('path point and plane follow the selected guide and save a fractional position', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Stations',
    features: [feature({ name: 'Helical guide', datum: 22, width: 24, pitch: 20, turns: 1.5 })],
  })
  const fraction = page.getByRole('spinbutton', { name: 'Fraction', exact: true })
  for (const name of ['Point along path', 'Plane along path']) {
    await button(page, 'Helical guide').click()
    await choose(page, name)
    await expect(page.getByLabel('Guide curve')).toHaveValue('1')
    await fraction.fill('1.1')
    await expect(button(page, 'Accept')).toBeDisabled()
    await fraction.fill('0.25')
    if (name.startsWith('Plane')) await button(page, 'Flip normal').click()
    await button(page, 'Accept').click()
  }
  await page.reload()
  await button(page, 'Plane along path 1').dblclick()
  await expect(fraction).toHaveValue('0.25')
  await page.keyboard.press('Escape')
  const features = (await saved(page)).features
  expect(features[1]).toMatchObject({ datum: 35, reference: 1, edge_fraction: 0.25 })
  expect(features[2]).toMatchObject({ datum: 36, reference: 1, edge_fraction: 0.25, reverse: true })
})
