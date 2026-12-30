import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const current = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
async function download(page: Page, action: () => Promise<unknown>) {
  const file = page.waitForEvent('download')
  await action()
  return readFile(await (await file).path(), 'utf8')
}
async function place(page: Page, action: string, x: number, accept = true) {
  await button(page, 'Insert').click()
  await page.locator('#properties [data-act="' + action + '"]').click()
  await page.getByRole('spinbutton', { name: 'X offset', exact: true }).fill(String(x))
  if (accept) await button(page, 'Accept').click()
  else await page.keyboard.press('Escape')
}
const pose = { x: 0, y: 0, z: 0, angle: 0 }
const arm = {
  ...empty(),
  name: 'Arm',
  start_in_assembly: true,
  features: [feature({ width: 20, length: 12, depth: 4 })],
  components: [
    { name: 'Pin', material: 'Brass' as const, features: [feature({ shape: 1, width: 8, depth: 10 })] },
  ],
  instances: [
    { ...pose, fixed: true },
    { ...pose, parent: 1, component: 1, z: 4, mate: 1, spin: 30 },
  ],
}
test('embed, save, reopen and update a rigid subassembly without detaching its occurrences', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, arm)
  await openProject(page, { ...empty(), start_in_assembly: true, name: 'Pair' })
  await place(page, 'pick-tab0', 15, false)
  expect((await current(page)).components).toBeUndefined()
  await place(page, 'pick-tab0', -20)
  await place(page, 'pick-part1', 20)
  await expect(page.locator('#tree .row')).toHaveText(['Arm <1>', 'Arm <2>'])
  await expect(page.locator('#details')).toContainText('Mixed')
  const bom = 'Item,Part,Material,Quantity\r\n1,Arm / Part 1,Aluminum,2\r\n2,Arm / Pin,Brass,2\r\n'
  expect(await download(page, () => search(page, 'Export BOM CSV'))).toEqual(bom)
  expect(await download(page, () => search(page, 'Export instance placements CSV'))).toContain(
    'Arm <1>,Mixed,Active',
  )
  const saved = readProject(await download(page, () => page.keyboard.press('Control+s')))
  expect(saved.components?.[0].instances).toEqual(arm.instances)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await button(page, 'Arm <1>').click()
  await search(page, 'Open subassembly')
  await expect(page.locator('#doc-name')).toHaveText('Arm')
  await button(page, 'Revolute · 2 to 1').click()
  await page.getByRole('spinbutton', { name: 'Spin', exact: true }).fill('65')
  await button(page, 'Accept').click()
  await page.getByRole('tab', { name: 'Pair', exact: true }).click()
  expect((await current(page)).components?.[0].instances?.[1].spin).toBe(30)
  await button(page, 'Arm <2>').click()
  await search(page, 'Update component from tab')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption({ label: 'Arm · Tab 2' })
  await button(page, 'Update all').click()
  const updated = await current(page)
  expect(updated.instances).toEqual(saved.instances)
  expect(updated.components?.[0].instances?.[1].spin).toBe(65)
  await page.locator('header [data-act=undo]').click()
  expect((await current(page)).components?.[0].instances?.[1].spin).toBe(30)
  await page.locator('header [data-act=redo]').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Pair')
  expect((await current(page)).components?.[0].instances?.[1].spin).toBe(65)
  expect(await download(page, () => search(page, 'Export BOM CSV'))).toEqual(bom)
})
