import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const o = { x: 0, y: 0, z: 0, angle: 0 }
const arm: Project = {
  ...empty(),
  name: 'Probe fixture',
  start_in_assembly: true,
  features: [feature({ width: 10, length: 8, depth: 2 })],
  instances: [
    { ...o, fixed: true },
    { ...o, parent: 1, z: 4, mate: 1, spin: 30 },
    { ...o, parent: 2, z: 4, x: 40, mate: 1, spin: 60, spin_min: 0, spin_max: 135 },
    { ...o, parent: 3, z: 4, x: 30, mate: 2, travel_min: -3, travel_max: 6 },
    { ...o, parent: 2, suppressed: true },
  ],
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
const set = (page: Page, name: string, value: number) =>
  page.getByRole('spinbutton', { name, exact: true }).fill(String(value))

async function choosePoint(page: Page) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Reach point')
  await button(page, 'Reach point').click()
  const choice = page.getByRole('combobox', { name: 'Instance', exact: true })
  await expect(choice.locator('option')).toHaveCount(3)
  await choice.selectOption('3')
  await set(page, 'Local Z', 2)
  await set(page, 'World X', 40)
  await set(page, 'World Y', 30)
  await set(page, 'World Z', 16)
}

test('Reach point previews local offsets, applies drives together, and reopens with the same pose', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, arm)
  await expect(page.locator('#tools')).not.toContainText('Reach point')
  await choosePoint(page)
  const report = page.locator('#reach-report')
  await button(page, 'Solve position').click()
  await expect(report).toContainText('40.0000, 30.0000, 16.0000')
  await expect(report).toContainText('Instance 4 travel')
  await expect(report).toContainText('Instance 2 spin')
  expect((await stored(page)).instances).toEqual(arm.instances)
  await set(page, 'World Z', 21)
  await expect(button(page, 'Apply pose')).toHaveCount(0)
  await button(page, 'Solve position').click()
  await expect(report).toContainText('No pose found')
  await expect(button(page, 'Apply pose')).toHaveCount(0)
  await button(page, 'Done').click()
  expect((await stored(page)).instances).toEqual(arm.instances)
  await choosePoint(page)
  await button(page, 'Solve position').click()
  await button(page, 'Apply pose').click()
  const posed = await stored(page)
  expect(posed.instances[1].spin).toBeCloseTo(0, 5)
  expect(posed.instances[2].spin).toBeCloseTo(90, 5)
  expect(posed.instances[3].travel).toBeCloseTo(2, 5)
  expect(posed.instances[4]).toEqual(arm.instances[4])
  await page.locator('header [data-act=undo]').click()
  expect((await stored(page)).instances).toEqual(arm.instances)
  await page.locator('header [data-act=redo]').click()
  expect((await stored(page)).instances).toEqual(posed.instances)
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await download.path(), 'utf8'))
  expect(saved.instances).toEqual(posed.instances)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await choosePoint(page)
  await button(page, 'Solve position').click()
  await expect(report).toContainText('Already at the target')
  await expect(button(page, 'Apply pose')).toHaveCount(0)
  await button(page, 'Done').click()
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, 'Reach point')).toHaveCount(0)
})
