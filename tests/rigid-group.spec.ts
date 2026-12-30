import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const o = { x: 0, y: 0, z: 0, angle: 0 }
const fixture: Project = {
  ...empty(),
  name: 'Turntable',
  start_in_assembly: true,
  features: [feature({ width: 12, length: 6, depth: 4 })],
  components: [{ name: 'Pin', material: 'Brass', features: [feature({ shape: 1, width: 4, depth: 12 })] }],
  instances: [
    { ...o, fixed: true },
    { ...o, x: 10, z: 6, parent: 1, mate: 1, spin: 0 },
    { ...o, x: 20, z: 6, component: 1 },
    { ...o, x: 10, y: 12, z: 6, angle: 20 },
    { ...o, x: 15, y: 12, z: 6, parent: 2 },
  ],
}
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const member = (page: Page, index: number) =>
  page.getByRole('combobox', { name: 'Member ' + index, exact: true })
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})
test('as-built grouping follows the moving anchor, preserves configurations, reloads and releases atomically', async ({
  page,
}) => {
  await openProject(page, fixture)
  await expect(page.locator('#tools')).not.toContainText('Rigid group')
  await search(page, 'Rigid group')
  const anchor = page.getByRole('combobox', { name: 'Anchor', exact: true })
  await anchor.selectOption('1')
  await expect(member(page, 5)).toHaveCount(0)
  await member(page, 3).selectOption({ label: 'Skip' })
  await member(page, 4).selectOption({ label: 'Skip' })
  await button(page, 'Group members').click()
  await expect(page.locator('dialog [role=alert]')).toContainText('at least one')
  expect((await stored(page)).instances).toEqual(fixture.instances)
  await member(page, 3).selectOption({ label: 'Group' })
  await member(page, 4).selectOption({ label: 'Group' })
  await button(page, 'Group members').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const group = (await stored(page)).instances
  expect(group[2]).toEqual({ ...o, x: 10, parent: 2, mate: 15, component: 1 })
  expect(group[3]).toEqual({ ...o, y: 12, angle: 20, parent: 2, mate: 15 })
  expect(group[4]).toEqual(fixture.instances[4])
  await page.locator('header [data-act=undo]').click()
  expect((await stored(page)).instances).toEqual(fixture.instances)
  await page.locator('header [data-act=redo]').click()
  expect((await stored(page)).instances).toEqual(group)
  await search(page, 'Assembly configurations')
  await page.getByLabel('Configuration name').fill('As built')
  await button(page, 'Save configuration').click()
  await button(page, 'Rigid group · 3 to 2').click()
  await expect(page.locator('#properties')).toContainText('Release rigid group')
  await expect(page.getByLabel('X offset')).toHaveCount(0)
  await button(page, 'Cancel (Esc)').click()
  await button(page, 'Revolute · 2 to 1').click()
  await page.getByRole('spinbutton', { name: 'Spin', exact: true }).fill('90')
  await button(page, 'Accept').click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await download.path(), 'utf8'))
  expect(saved.instances[2]).toEqual(group[2])
  expect(saved.instances[1].spin).toBe(90)
  expect(saved.assembly_configurations?.[0].instances).toEqual(group)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await search(page, 'Release rigid group')
  await expect(anchor).toHaveValue('1')
  await expect(member(page, 5)).toHaveCount(0)
  await member(page, 3).selectOption({ label: 'Release' })
  await member(page, 4).selectOption({ label: 'Keep grouped' })
  await button(page, 'Release members').click()
  const released = (await stored(page)).instances
  expect(released[2]).toEqual({ ...o, component: 1, x: 10, y: 10, z: 6, angle: 90 })
  expect(released[3]).toEqual(group[3])
  expect(released[4]).toEqual(group[4])
  await page.locator('header [data-act=undo]').click()
  expect((await stored(page)).instances).toEqual(saved.instances)
  await page.locator('header [data-act=redo]').click()
  expect((await stored(page)).instances).toEqual(released)
  await search(page, 'Assembly configurations')
  await button(page, 'Apply As built').click()
  expect((await stored(page)).instances).toEqual(group)
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, 'Rigid group')).toHaveCount(0)
})
test('a suppressed anchor and its suppressed member can be released in place', async ({ page }) => {
  const doc = structuredClone(fixture)
  doc.instances[1].suppressed = true
  doc.instances[2] = { ...o, component: 1, parent: 2, mate: 15, x: 3, suppressed: true }
  await openProject(page, doc)
  await search(page, 'Release rigid group')
  await expect(page.locator('#rigid-members')).toContainText('Suppressed')
  await button(page, 'Release members').click()
  const released = (await stored(page)).instances
  expect(released[2]).toEqual({ ...o, component: 1, x: 13, z: 6, suppressed: true })
  expect(released[1]).toEqual(doc.instances[1])
  await search(page, 'Release rigid group')
  await expect(page.getByRole('dialog')).toContainText('no rigid groups')
})
