import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const o = { x: 0, y: 0, z: 0, angle: 0 }
const rig: Project = {
  ...empty(),
  name: 'Travel fixture',
  start_in_assembly: true,
  features: [feature({ width: 10, length: 6, depth: 2 })],
  instances: [
    { ...o, z: -7, fixed: true },
    { ...o, z: 7, parent: 1, mate: 2, travel: 0.4, travel_min: -12, travel_max: 12 },
    { ...o, parent: 1, z: 13 },
  ],
}
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function search(page: Page, name = 'Find joint limits') {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})
test('limits are opt-in, rechecked and undoable, and survive saving and reopening without moving the slider', async ({
  page,
}) => {
  await openProject(page, rig)
  await expect(page.locator('#tools')).not.toContainText('Find joint limits')
  await search(page)
  const report = page.locator('#limits-report')
  const samples = page.getByRole('spinbutton', { name: 'Samples per side' })
  await expect(page.getByRole('combobox', { name: 'Driver' })).toHaveValue('1:1')
  await button(page, 'Find limits').click()
  await expect(report).toContainText('instances 1 and 2')
  await expect(report).toContainText('instances 2 and 3')
  expect((await stored(page)).instances).toEqual(rig.instances)
  await samples.fill('16')
  await expect(button(page, 'Apply limits')).toHaveCount(0)
  await button(page, 'Find limits').click()
  await button(page, 'Done').click()
  expect((await stored(page)).instances).toEqual(rig.instances)
  await search(page)
  await button(page, 'Find limits').click()
  await button(page, 'Apply limits').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const doc = await stored(page)
  const bounds = doc.instances[1]
  expect(bounds.travel_min).toBeCloseTo(-5, 3)
  expect(bounds.travel_max).toBeCloseTo(4, 3)
  expect(doc.instances).toEqual([
    rig.instances[0],
    { ...rig.instances[1], travel_min: bounds.travel_min, travel_max: bounds.travel_max },
    rig.instances[2],
  ])
  await page.locator('header [data-act=undo]').click()
  expect((await stored(page)).instances).toEqual(rig.instances)
  await page.locator('header [data-act=redo]').click()
  expect((await stored(page)).instances).toEqual(doc.instances)
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await download.path(), 'utf8'))
  expect(saved.instances).toEqual(doc.instances)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await search(page)
  await button(page, 'Find limits').click()
  await expect(report).toContainText('No changes')
  await expect(button(page, 'Apply limits')).toHaveCount(0)
  await button(page, 'Done').click()
  await search(page, 'Joint sweep')
  await button(page, 'Run sweep').click()
  await expect(page.locator('#sweep-report')).toContainText('No interference detected')
  await button(page, 'Done').click()
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, 'Find joint limits')).toHaveCount(0)
})
test('existing interference stops the search without touching the document', async ({ page }) => {
  const jam = structuredClone(rig)
  jam.instances[1].travel = 5
  await openProject(page, jam)
  await search(page)
  await button(page, 'Find limits').click()
  await expect(page.locator('#limits-report')).toContainText('current pose')
  await expect(button(page, 'Apply limits')).toHaveCount(0)
  await page.keyboard.press('Escape')
  expect((await stored(page)).instances).toEqual(jam.instances)
})
