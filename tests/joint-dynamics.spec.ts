import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const o = { x: 0, y: 0, z: 0, angle: 0 }
const rig: Project = {
  ...empty(),
  name: 'Dynamics fixture',
  start_in_assembly: true,
  features: [feature({ width: 100, length: 100, depth: 100 })],
  instances: [
    { ...o, z: -151, fixed: true },
    { ...o, z: 7, parent: 1, mate: 2, travel: 0.4, travel_min: -12, travel_max: 12 },
    { ...o, parent: 1, z: 204 },
  ],
}
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function search(page: Page, name = 'Joint dynamics') {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})

test('study an offline slide, export SI response, save settings separately, undo, redo and reopen', async ({
  page,
}) => {
  await openProject(page, rig)
  await expect(page.locator('#tools')).not.toContainText('Joint dynamics')
  await search(page)
  const report = page.locator('#dynamic-report')
  const edit = (name: string, value: string) =>
    page.getByRole('spinbutton', { name, exact: true }).fill(value)
  await edit('Effort limit', '1')
  await edit('Speed limit', '0.03')
  await edit('Friction', '0')
  await edit('Force', '2')
  await page.getByRole('combobox', { name: 'Gravity' }).selectOption('0')
  await button(page, 'Run study').click()
  await expect(report).toContainText('Upper stop')
  await expect(report).toContainText('12.0000 mm')
  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Export dynamics CSV').click(),
  ])
  expect(await readFile(await csv.path(), 'utf8')).toContain(',Upper\r\n')
  expect((await stored(page)).instances).toEqual(rig.instances)
  await edit('Initial speed', '0.1')
  await expect(button(page, 'Export dynamics CSV')).toHaveCount(0)
  await button(page, 'Run study').click()
  await expect(report).toContainText('initial speed')
  await edit('Initial speed', '0')
  await button(page, 'Save settings').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const doc = await stored(page)
  expect(doc.instances[1]).toEqual({
    ...rig.instances[1],
    dynamics: [{ axis: 1, effort: 1, velocity: 0.03, friction: 0 }],
  })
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
  await expect(page.getByRole('spinbutton', { name: 'Friction' })).toHaveValue('0.0')
  await edit('Effort limit', '')
  await edit('Speed limit', '')
  await edit('Friction', '')
  await button(page, 'Save settings').click()
  expect((await stored(page)).instances).toEqual(rig.instances)
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, 'Joint dynamics')).toHaveCount(0)
})
test('planar coordinates keep separate settings, unit labels and loads', async ({ page }) => {
  const doc = structuredClone(rig)
  doc.instances[1] = { ...doc.instances[1], mate: 5, dynamics: [{ axis: 0, damping: 0.02 }] }
  await openProject(page, doc)
  await search(page)
  await expect(page.getByRole('spinbutton', { name: 'Damping' })).toHaveValue('0.02')
  await page.getByRole('spinbutton', { name: 'Torque' }).fill('0.0001')
  await button(page, 'Run study').click()
  await expect(page.locator('#dynamic-report')).toContainText('Effective inertia')
  await page.getByRole('combobox', { name: 'Driver' }).selectOption('1:2')
  await expect(page.getByRole('spinbutton', { name: 'Force' })).toHaveValue('0.0')
  await expect(page.getByRole('spinbutton', { name: 'Damping' })).toHaveValue('')
  await page.getByRole('spinbutton', { name: 'Damping' }).fill('2')
  await button(page, 'Save settings').click()
  expect((await stored(page)).instances[1].dynamics).toEqual([
    { axis: 0, damping: 0.02 },
    { axis: 2, damping: 2 },
  ])
})
