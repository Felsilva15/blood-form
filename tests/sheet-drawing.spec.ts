import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
async function dxf(page: Page, action: () => Promise<unknown>) {
  const file = page.waitForEvent('download')
  await action()
  const download = await file
  expect(download.suggestedFilename()).toMatch(/\.dxf$/)
  return readFile(await download.path(), 'utf8')
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})
test('sheet metal accepts a return bend, validates stock and updates the blank after editing', async ({
  page,
}) => {
  await search(page, 'Sheet metal channel')
  await expect(field(page, 'Web width')).toHaveValue('60.00')
  const k = field(page, 'K-factor')
  await k.fill('0.75')
  await expect(button(page, 'Accept')).toBeDisabled()
  await k.fill('0.35')
  await field(page, 'Left bend').fill('-65')
  await button(page, 'Accept').click()
  const doc = readProject(await saved(page))
  expect(doc.features[0]).toMatchObject({ shell_kind: 22, edge_fraction: 0.35, draft: -65 })
  const flat = () => dxf(page, () => search(page, 'Export flat pattern DXF'))
  const first = await flat()
  await search(page, 'Part configurations')
  await page.getByLabel('Configuration name').fill('Original bends')
  await button(page, 'Save configuration').click()
  expect(first).toContain('BEND_UP')
  expect(first).toContain('BEND_DOWN')
  await page.reload()
  await button(page, 'Sheet metal channel 1').dblclick()
  await expect(field(page, 'Left bend')).toHaveValue('-65.00')
  await field(page, 'Web width').fill('85')
  await button(page, 'Accept').click()
  expect(await flat()).not.toEqual(first)
  await page.locator('header [data-act=undo]').click()
  expect(await flat()).toEqual(first)
  await button(page, 'Sheet metal channel 1').dblclick()
  await field(page, 'Left flange').fill('0')
  await field(page, 'Left bend').fill('0')
  await button(page, 'Accept').click()
  expect(readProject(await saved(page)).features[0]).toMatchObject({ second: 0, draft: 0 })
  const angleBlank = await flat()
  expect(angleBlank).not.toEqual(first)
  await search(page, 'Parameters')
  await page
    .getByRole('textbox', { name: 'Expressions' })
    .fill('let gauge = 2.5\nthickness = gauge\nradius = 2 * gauge\nangle = 84\nedge_fraction = 0.33')
  await expect(page.locator('#parameter-feedback')).toContainText('84.0000°')
  await button(page, 'Apply').click()
  const driven = await flat()
  expect(driven).not.toEqual(angleBlank)
  await button(page, 'Sheet metal channel 1').dblclick()
  await expect(field(page, 'Thickness')).toHaveAttribute('readonly', '')
  await expect(field(page, 'Right bend')).toHaveValue('84.00')
  await page.keyboard.press('Escape')
  await page.reload()
  await button(page, 'Sheet metal channel 1').click()
  expect(await flat()).toEqual(driven)
  await search(page, 'Part configurations')
  await button(page, 'Apply Original bends').click()
  expect(await flat()).toEqual(first)
  await search(page, 'Sheet metal channel')
  await expect(page.locator('#toast')).toContainText('new Part Studio')
})
test('drawing DXF regenerates visible and hidden lines without editing the model', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Pocket',
    features: [
      feature({ name: 'Plate', width: 40, length: 24, depth: 12 }),
      feature({ name: 'Recess', width: 16, length: 8, depth: 5, z: 12, cut: true }),
    ],
  })
  const before = await saved(page)
  await search(page, 'Export drawing DXF')
  await field(page, 'Scale').fill('0')
  await button(page, 'Export DXF').click()
  await expect(page.locator('dialog [role=alert]').first()).toBeVisible()
  await field(page, 'Scale').fill('1')
  const download = () => dxf(page, () => button(page, 'Export DXF').click())
  const all = await download()
  for (const layer of ['FRONT_VISIBLE', 'TOP_VISIBLE', 'RIGHT_VISIBLE', 'FRONT_HIDDEN', 'RIGHT_HIDDEN'])
    expect(all).toContain(layer)
  expect(all).toContain('LINE')
  expect(all).toContain('EOF')
  await search(page, 'Export drawing DXF')
  await page.getByRole('combobox', { name: 'Hidden edges' }).selectOption('no')
  const visible = await download()
  expect(visible.length).toBeLessThan(all.length)
  await search(page, 'Export drawing DXF')
  await field(page, 'Scale').fill('0.5')
  expect(await download()).not.toEqual(all)
  expect(await saved(page)).toEqual(before)
})

test('an assembly drawing uses the mated sources even with an empty Part Studio', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Bridge',
    start_in_assembly: true,
    components: [
      { name: 'Foot', material: 'Brass', features: [feature({ width: 30, length: 30, depth: 5 })] },
      { name: 'Post', material: 'Steel', features: [feature({ width: 10, length: 10, depth: 20 })] },
    ],
    instances: [
      { x: 0, y: 0, z: 0, angle: 0, component: 1 },
      { x: 0, y: 0, z: 5, angle: 0, component: 2, parent: 1 },
      { x: 100, y: 200, z: 50, angle: 0, component: 2, suppressed: true },
    ],
  })
  const before = await saved(page)
  await search(page, 'Export drawing DXF')
  await field(page, 'Scale').fill('0.5')
  await page.getByRole('combobox', { name: 'Hidden edges' }).selectOption('no')
  const file = await dxf(page, () => button(page, 'Export DXF').click())
  expect(file).toContain('$EXTMAX\n10\n50.0\n20\n47.5\n')
  expect(file).not.toContain('TOP_HIDDEN')
  expect(file).toContain('FRONT_VISIBLE')
  expect(await saved(page)).toEqual(before)
})

test('developed blank contains its through cut and the nominal blank stays intact', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Drilled angle',
    features: [
      feature({
        name: 'Folded channel',
        shell_kind: 22,
        width: 60,
        length: 100,
        depth: 25,
        angle: 90,
        second: 18,
        draft: -90,
        radius: 3,
        thickness: 2,
        edge_fraction: 0.4,
      }),
      feature({ name: 'Drill', shape: 1, width: 6, cut: true, through: true, x: 10, y: 5 }),
    ],
  })
  await button(page, 'Folded channel').click()
  const before = await saved(page)
  const blank = await dxf(page, () => search(page, 'Export flat pattern DXF'))
  expect(blank).not.toContain('CIRCLE')
  const cut = await dxf(page, () => search(page, 'Export developed DXF'))
  expect(cut).toContain('CIRCLE')
  expect(cut).toContain('BEND_UP')
  expect(cut).toContain('BEND_DOWN')
  expect(await saved(page)).toEqual(before)
})

test('optional dimensions measure the full assembly at half scale', async ({ page }) => {
  const pos = { x: 0, y: 0, z: 0, angle: 0 }
  await openProject(page, {
    ...empty(),
    name: 'Posts',
    start_in_assembly: true,
    features: [feature({ name: 'Post', width: 10, length: 8, depth: 30 })],
    instances: [pos, { ...pos, x: 31 }, { ...pos, x: 100, suppressed: true }],
  })
  await search(page, 'Export drawing DXF')
  await field(page, 'Scale').fill('0.5')
  await page.getByRole('combobox', { name: 'Dimensions' }).selectOption('yes')
  const file = await dxf(page, () => button(page, 'Export DXF').click())
  expect(file.match(/\nDIMENSION\n/g)).toHaveLength(3)
  for (const val of ['41', '8', '30']) expect(file).toContain('\n1\n' + val + '\n')
})

test('bend report and table use nominal stock in the order of the flat blank', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Rail',
    features: [
      feature({
        name: 'Folded channel',
        shell_kind: 22,
        width: 60,
        length: 100,
        depth: 25,
        angle: 90,
        second: 18,
        draft: -90,
        radius: 3,
        thickness: 2,
        edge_fraction: 0.4,
      }),
      feature({ name: 'Drill', shape: 1, width: 6, cut: true, through: true, x: 10, y: 5 }),
    ],
  })
  await button(page, 'Folded channel').click()
  const before = await saved(page)
  await search(page, 'Sheet metal properties')
  const info = page.locator('dialog[open]')
  await expect(info).toContainText('114.9381 mm')
  await expect(info).toContainText('Left bend')
  await expect(info).toContainText('Right bend')
  await expect(info).toContainText('−90.0000 °')
  await button(page, 'Done').click()
  const download = page.waitForEvent('download')
  await search(page, 'Export bend table CSV')
  const csv = await download
  expect(csv.suggestedFilename()).toMatch(/\.csv$/)
  const [header, left, right] = (await readFile(await csv.path(), 'utf8')).trim().split('\r\n')
  expect(header).toContain('Flat center X mm')
  expect(left.split(',')[0]).toBe('Left')
  expect(right.split(',')[0]).toBe('Right')
  expect(Number(left.split(',')[1])).toBe(-90)
  expect(Number(left.split(',')[11])).toBeCloseTo(18 + (3.8 * Math.PI) / 4, 7)
  expect(Number(right.split(',')[11])).toBeCloseTo(78 + (3 * 3.8 * Math.PI) / 4, 7)
  expect(await saved(page)).toEqual(before)
})

test('named sheets reopen, regenerate a dimension from the current part and protect an older sheet on a failed save', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Motion',
    features: [feature({ name: 'Plate', width: 40, length: 24, depth: 12 })],
  })
  const manage = () => search(page, 'Drawing sheets')
  const save = () => button(page, 'Save sheet').click()
  const title = page.getByLabel('Sheet name')
  await manage()
  await title.fill('Detail & guide')
  await page.getByLabel('Revision').fill('D')
  await page.getByLabel('Paper', { exact: true }).selectOption('Letter')
  await page.getByLabel('Dimensions', { exact: true }).selectOption('yes')
  await field(page, 'Scale').fill('2')
  await save()
  await expect(page.getByRole('dialog')).toBeHidden()
  const initial = await saved(page)
  expect(readProject(initial).drawing_sheets).toEqual([
    {
      name: 'Detail & guide',
      revision: 'D',
      assembly: false,
      paper: 'Letter',
      scale: 2,
      dimensions: true,
      hidden: true,
    },
  ])
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Motion')
  await manage()
  await button(page, 'Edit Detail & guide').click()
  await expect(title).toHaveValue('Detail & guide')
  await expect(page.getByLabel('Paper', { exact: true })).toHaveValue('Letter')
  await expect(field(page, 'Scale')).toHaveValue('2.0')
  await field(page, 'Scale').fill('20')
  await save()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('fit')
  expect(await saved(page)).toEqual(initial)
  const get = () => dxf(page, () => button(page, 'Export Detail & guide').click())
  const file = await get()
  expect(file).toContain('\n1\n40\n')
  expect(file).toContain('\n1\nREV D\n')
  expect(file).toContain('\n1\nDetail & guide\n')
  await button(page, 'Plate').dblclick()
  await field(page, 'Width').fill('46')
  await button(page, 'Accept').click()
  await manage()
  expect(await get()).toContain('\n1\n46\n')
  await manage()
  await button(page, 'Delete Detail & guide').click()
  expect(readProject(await saved(page)).drawing_sheets).toBeUndefined()
  await page.keyboard.press('Control+z')
  expect(readProject(await saved(page)).drawing_sheets?.length).toBe(1)
})

test('assembly sheets export solved extents without leaking part-only sheets', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Pair',
    start_in_assembly: true,
    features: [feature({ name: 'Plate', width: 40, length: 24, depth: 12 })],
    instances: [
      { x: 0, y: 0, z: 0, angle: 0 },
      { x: 55, y: 0, z: 0, angle: 0, parent: 1 },
    ],
    drawing_sheets: [
      { name: 'Part', revision: '', paper: 'A4', scale: 1, dimensions: true, hidden: true, assembly: false },
    ],
  })
  await search(page, 'Drawing sheets')
  await expect(button(page, 'Edit Part')).toHaveCount(0)
  await page.getByLabel('Sheet name').fill('Pair layout')
  await page.getByLabel('Dimensions', { exact: true }).selectOption('yes')
  await button(page, 'Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(readProject(await saved(page)).drawing_sheets?.[1].assembly).toBe(true)
  await search(page, 'Drawing sheets')
  const file = await dxf(page, () => button(page, 'Export Pair layout').click())
  expect(file).toContain('\n1\n95\n')
})
