import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const origin = { x: 0, y: 0, z: 0, angle: 0 }
const jig: Project = {
  ...empty(),
  name: 'Indexing rig',
  start_in_assembly: true,
  features: [feature({ width: 80, length: 40, depth: 4 })],
  components: [
    {
      name: 'Lever',
      material: 'Brass',
      features: [feature({ width: 12, length: 6, depth: 4 })],
    },
    {
      name: 'Rack',
      material: 'Steel',
      features: [feature({ width: 12, length: 8, depth: 4 })],
    },
    {
      name: 'Stop',
      material: 'Steel',
      features: [feature({ width: 8, length: 8, depth: 6 })],
    },
  ],
  instances: [
    { ...origin, fixed: true },
    {
      ...origin,
      parent: 1,
      component: 1,
      y: 10,
      z: 5,
      mate: 1,
      spin_min: 0,
      spin_max: 180,
    },
    {
      ...origin,
      parent: 1,
      component: 2,
      x: -22,
      y: -8,
      z: 5,
      mate: 8,
      driver: 2,
      lead: 80,
    },
    { ...origin, parent: 1, component: 3, x: 14, y: -8, z: 5 },
    { ...origin, parent: 1, component: 1, x: -31, z: 14, mate: 5 },
  ],
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
async function sweep(page: Page) {
  await expect(page.locator('#tools')).not.toContainText('Joint sweep')
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Joint sweep')
  await button(page, 'Joint sweep').click()
  await expect(page.getByRole('dialog')).toContainText('Joint sweep')
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})
test('Joint sweep keeps selected coordinate and CSV local to the dialog across edits and reloads', async ({
  page,
}) => {
  await openProject(page, jig)
  const before = await stored(page)
  await button(page, 'Lever <5>').click()
  await sweep(page)
  const driver = page.getByRole('combobox', { name: 'Driver' })
  await expect(driver).toHaveValue('4:0')
  await expect(driver.locator('option')).toHaveCount(4)
  await driver.selectOption('1:0')
  await button(page, 'Run sweep').click()
  const report = page.locator('#sweep-report')
  await expect(report).toContainText(/Sample 8 · 126(?:\.0+)?°/)
  await expect(report).toContainText('Instances 3 and 4')
  await expect(report).toContainText(/64(?:\.0+)? mm³/)
  const pending = page.waitForEvent('download')
  await button(page, 'Export CSV').click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('Indexing rig-joint-sweep.csv')
  const csv = await readFile(await file.path(), 'utf8')
  expect(csv.split('\r\n').filter((line) => line.includes('Interference'))).toHaveLength(4)
  const first = csv
    .split('\r\n')
    .find((line) => line.includes('Interference'))!
    .split(',')
  expect(first.slice(0, 4)).toEqual(['8', '2', 'Spin deg', '126.0'])
  expect(first.slice(5, 7).map(Number)).toEqual([3, 4])
  expect(Number(first[7])).toBeCloseTo(64, 8)
  await page.getByRole('spinbutton', { name: 'Samples' }).fill('3')
  await expect(button(page, 'Export CSV')).toHaveCount(0)
  await button(page, 'Run sweep').click()
  await expect(report).toContainText(/Sample 3 · 180(?:\.0+)?°/)
  await driver.selectOption('4:2')
  await expect(button(page, 'Export CSV')).toHaveCount(0)
  await button(page, 'Run sweep').click()
  await expect(report).toContainText('No interference detected')
  await button(page, 'Done').click()
  expect(await stored(page)).toBe(before)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(jig.name)
  expect(await stored(page)).toBe(before)
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, 'Joint sweep')).toHaveCount(0)
})
test('an overdriven rack refuses the whole sweep without replacing the project', async ({ page }) => {
  const blocked = structuredClone(jig)
  blocked.instances[2].travel_max = 32
  await openProject(page, blocked)
  const before = await stored(page)
  await sweep(page)
  await button(page, 'Run sweep').click()
  await expect(page.getByRole('dialog')).toContainText('limits')
  await expect(button(page, 'Export CSV')).toHaveCount(0)
  await page.keyboard.press('Escape')
  expect(await stored(page)).toBe(before)
})
