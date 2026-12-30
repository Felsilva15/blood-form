import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const current = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
async function csv(page: Page, name: string) {
  const download = page.waitForEvent('download')
  await search(page, name)
  return readFile(await (await download).path(), 'utf8')
}
const pin = {
  ...empty(),
  name: 'Dowel',
  material: 'Steel' as const,
  features: [feature({ name: 'Turn', shape: 1, width: 8, depth: 12 })],
}
const pad = {
  ...empty(),
  name: 'Stop',
  material: 'Brass' as const,
  features: [feature({ name: 'Blank', width: 20, length: 20, depth: 5 })],
}
const start = { ...empty(), name: 'Fixture', start_in_assembly: true }
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  for (const doc of [pin, pad, start]) await openProject(page, doc)
})
async function place(page: Page, action: string, x: number, accept = true) {
  await button(page, 'Insert').click()
  await page.locator('#properties [data-act="' + action + '"]').click()
  await page.getByRole('spinbutton', { name: 'X offset', exact: true }).fill(String(x))
  if (accept) await button(page, 'Accept').click()
  else await page.keyboard.press('Escape')
}
test('insert, reuse and save independent solids without changing source tabs', async ({ page }) => {
  await place(page, 'pick-tab0', 12, false)
  expect((await current(page)).components).toBeUndefined()
  await place(page, 'pick-tab0', 0)
  await place(page, 'pick-tab1', 30)
  await place(page, 'pick-part1', 60)
  await expect(page.locator('#tree .row')).toHaveText(['Dowel <1>', 'Stop <2>', 'Dowel <3>'])
  const doc = await current(page)
  expect(doc.components?.map((p) => p.name)).toEqual(['Dowel', 'Stop'])
  expect(doc.instances.map((p) => p.component)).toEqual([1, 2, 1])
  const detail = page.locator('#details')
  await expect(detail).toContainText('3.21 cm³')
  await expect(detail).toContainText('26.47 g')
  await expect(detail).toContainText('Mixed')
  const itemized = 'Item,Part,Material,Quantity\r\n1,Dowel,Steel,2\r\n2,Stop,Brass,1\r\n'
  expect(await csv(page, 'Export BOM CSV')).toBe(itemized)
  const placement = (await csv(page, 'Export instance placements CSV')).split('\r\n')[2].split(',')
  expect(placement.slice(2, 6)).toEqual(['Stop <2>', 'Brass', 'Active', 'Free'])
  expect(placement.slice(8).map(Number)).toEqual([30, 0, 0, 0])
  await button(page, 'Bill of materials').click()
  await expect(page.locator('#inspect')).toContainText('Dowel2MaterialSteelStop1MaterialBrass')
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await download.path(), 'utf8'))
  expect(saved.instances).toEqual(doc.instances)
  expect(saved.components?.[0].features[0].width).toBe(8)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Fixture')
  expect(await csv(page, 'Export BOM CSV')).toBe(itemized)
  await page.getByRole('tab', { name: 'Dowel', exact: true }).click()
  expect((await current(page)).instances).toHaveLength(0)
  expect((await current(page)).components).toBeUndefined()
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  expect(await csv(page, 'Export BOM CSV')).toBe(itemized)
  await button(page, 'Dowel <1>').click()
  await search(page, 'Open component in Part Studio')
  await expect(page.locator('#doc-name')).toHaveText('Dowel')
  await expect(page.locator('#tree .row')).toHaveText('Turn')
})
test('replace one occurrence or update a shared source with undo and redo', async ({ page }) => {
  await place(page, 'pick-tab0', 0)
  await place(page, 'pick-part1', 30)
  await search(page, 'Replace component')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption({ label: 'Stop · Tab 2' })
  await button(page, 'Replace').click()
  await expect(page.locator('#tree .row')).toHaveText(['Dowel <1>', 'Stop <2>'])
  expect((await current(page)).instances[1]).toMatchObject({ x: 30, component: 2 })
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('#tree .row')).toHaveText(['Dowel <1>', 'Dowel <2>'])
  await search(page, 'Update component from tab')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption({ label: 'Stop · Tab 2' })
  await button(page, 'Update all').click()
  await expect(page.locator('#tree .row')).toHaveText(['Stop <1>', 'Stop <2>'])
  expect((await current(page)).components).toHaveLength(1)
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('#tree .row')).toHaveText(['Dowel <1>', 'Dowel <2>'])
  await page.locator('header [data-act=redo]').click()
  await expect(page.locator('#tree .row')).toHaveText(['Stop <1>', 'Stop <2>'])
})

test('removing the last local solid cannot strand a mixed assembly on reload', async ({ page }) => {
  const pose = { x: 0, y: 0, z: 0, angle: 0 }
  await openProject(page, {
    ...pad,
    name: 'Fixture with base',
    components: [{ name: pin.name, features: pin.features, material: pin.material }],
    instances: [pose, { ...pose, x: 30, component: 1 }],
  })
  const before = await current(page)
  await page.getByTitle('Suppress Blank', { exact: true }).click()
  await expect(page.locator('#toast')).toContainText('Part 1')
  expect(await current(page)).toEqual(before)
  await page.reload()
  await switchWorkspace(page, 'Assemble')
  await expect(page.locator('#tree .row')).toHaveText(['Part 1 <1>', 'Dowel <2>'])
  await button(page, 'Part 1 <1>').click({ button: 'right' })
  await page.locator('#menu').getByRole('button', { name: 'Suppress', exact: true }).click()
  await switchWorkspace(page, 'Model')
  await page.getByTitle('Suppress Blank', { exact: true }).click()
  await switchWorkspace(page, 'Assemble')
  expect((await current(page)).features[0].hidden).toBe(true)
  await expect(page.locator('#details')).toContainText('0.6 cm³')
})
