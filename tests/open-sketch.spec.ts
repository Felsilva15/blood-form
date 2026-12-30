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
async function exportCurve(page: Page, name: string) {
  await button(page, name).click()
  const grab = page.waitForEvent('download')
  await choose(page, 'Export curve DXF')
  return readFile(await (await grab).path(), 'utf8')
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
test('an editable line on a linked plane becomes a polyline and drives a sweep', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Beam',
    features: [
      feature({ name: 'Square profile', sketch: true, width: 2, length: 2 }),
      feature({ name: 'Deck', datum: 1, z: 5 }),
    ],
  })
  await button(page, 'Deck').click()
  await choose(page, 'Open line')
  await expect(page.getByLabel('Sketch plane', { exact: true })).toHaveValue('2')
  await page.getByLabel('End X', { exact: true }).fill('28')
  await button(page, 'Accept').click()
  expect(await exportCurve(page, 'Open line 1')).toContain('0\nLINE\n')
  await button(page, 'Open line 1').dblclick()
  await button(page, 'Add point').click()
  await expect(page.getByLabel('Point 2 X')).toHaveValue('28.0')
  await page.getByLabel('End Y', { exact: true }).fill('15')
  await page.getByLabel('End X', { exact: true }).fill('28')
  await button(page, 'Accept').click()
  await page.reload()
  expect((await exportCurve(page, 'Open line 1')).match(/0\nVERTEX\n/g)).toHaveLength(3)
  await button(page, 'Square profile').click()
  await choose(page, 'Sweep on curve')
  await expect(page.getByLabel('Guide curve')).toHaveValue('3')
  await button(page, 'Accept').click()
  expect((await saved(page)).features.at(-1)).toMatchObject({ profile: 1, reference_c: 3, form: 4 })
})
test('an arc honors point order and exposes a path plane and an exact surface', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Arch',
    features: [
      feature({ name: 'Left', datum: 3, x: -12 }),
      feature({ name: 'Right point', datum: 3, x: 12 }),
      feature({ name: 'Crown', datum: 3, y: 12 }),
    ],
  })
  await button(page, 'Left').click()
  await button(page, 'Crown').click({ modifiers: ['Meta'] })
  await button(page, 'Right point').click({ modifiers: ['Meta'] })
  await choose(page, 'Open arc')
  await expect(page.getByLabel('Through', { exact: true })).toHaveValue('3')
  await page.getByLabel('Through', { exact: true }).selectOption('1')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('Through', { exact: true }).selectOption('3')
  await button(page, 'Accept').click()
  await page.reload()
  expect((await saved(page)).features.at(-1)).toMatchObject({ datum: 40, profiles: [1, 3, 2] })
  expect(await exportCurve(page, 'Open arc 1')).toContain('0\nARC\n')
  await choose(page, 'Plane along path')
  await expect(page.getByLabel('Guide curve')).toHaveValue('4')
  await button(page, 'Accept').click()
  await button(page, 'Open arc 1').click()
  await choose(page, 'Surface extrude')
  await page.getByLabel('Direction X').fill('0')
  await page.getByLabel('Direction Z').fill('1')
  await button(page, 'Accept').click()
  await button(page, 'Surface extrude 1').click()
  const grab = page.waitForEvent('download')
  await choose(page, 'Export surface STEP')
  expect(await readFile(await (await grab).path(), 'utf8')).toContain('RATIONAL_B_SPLINE_SURFACE')
})
test('open spline controls and direction survive edits and reloads', async ({ page }) => {
  await choose(page, 'Open spline')
  await page.getByLabel('Control 1 Y').fill('16')
  await page.getByLabel('Sketch plane', { exact: true }).selectOption('-1')
  await button(page, 'Reverse').click()
  await button(page, 'Accept').click()
  await page.reload()
  expect(await exportCurve(page, 'Open spline 1')).toContain('0\nSPLINE\n')
  const row = (await saved(page)).features[0]
  expect(row).toMatchObject({ datum: 41, support: 1, reverse: true })
  expect(row.rail[1].y).toBe(16)
})

test('Open polyline removes vertices until a single segment remains', async ({ page }) => {
  await choose(page, 'Open polyline')
  await button(page, 'Remove Point 2').click()
  await expect(page.getByLabel('Point 2 X')).toHaveCount(0)
  await button(page, 'Accept').click()
  expect((await saved(page)).features[0].rail).toHaveLength(2)
  expect(await exportCurve(page, 'Open polyline 1')).toContain('0\nLINE\n')
})
