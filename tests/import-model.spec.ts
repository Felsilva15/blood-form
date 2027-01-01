import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'
import { extrusion } from './fixtures.ts'
import { openProject } from './open-project.ts'

const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
// These dimensions also round-trip exactly through GLB's single-precision meters.
const stock = feature({ width: 62.5, length: 31.25, depth: 15.625 })
const box = cad.build([stock])!
const sketch = { ...stock, sketch: true }
const file = (name: string, bytes: Uint8Array) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(bytes),
})
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)

async function choose(page: Page, command: Locator, label: string) {
  await expect(command).toContainText(label)
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), command.click()])
  expect(await picker.element().getAttribute('id')).toBe('import-model')
  expect(picker.isMultiple()).toBe(false)
  return picker
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('File imports STEP into an editable project and preserves both tabs across reload', async ({ page }) => {
  const original = extrusion()
  await openProject(page, original)
  const before = readProject(await saved(page))
  await page.locator('header [data-menu=file]').click()
  const picker = await choose(page, page.locator('#menu [data-choice=import-model]'), 'Import model…')
  await picker.setFiles(file('Clamp v2.1.STP', cad.step(box)))
  await expect(page.locator('#doc-name')).toHaveText('Clamp v2.1')
  await page.locator('#tree .row').last().dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('12')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await page.reload()
  const tabs = page.locator('#project-tabs [role=tab]')
  await expect(tabs).toHaveText([original.name, 'Clamp v2.1'])
  await expect(page.locator('#doc-name')).toHaveText('Clamp v2.1')
  expect(cad.build(readProject(await saved(page)).features)!.volume).toBeCloseTo(62.5 * 31.25 * 12)
  await tabs.first().click()
  await expect(page.locator('#doc-name')).toHaveText(original.name)
  expect(readProject(await saved(page))).toEqual(before)
})

test('Home stays open after cancel and imports SVG and DXF as sketches', async ({ page }) => {
  await openProject(page, extrusion())
  const before = await saved(page)
  const home = page.locator('#home-screen')
  const pick = () => choose(page, home.locator('.home-nav [data-act=import-model]'), 'Import model')
  await page.locator('header [data-act=home-screen]').click()
  await (await pick()).setFiles([])
  await expect(home).toBeVisible()
  expect(await saved(page)).toBe(before)
  for (const format of ['svg', 'dxf'] as const) {
    if (!(await home.isVisible())) await page.locator('header [data-act=home-screen]').click()
    await (await pick()).setFiles(file('Outline-' + format + '.' + format, cad[format](sketch)))
    await expect(home).toBeHidden()
    await expect(page.locator('#doc-name')).toHaveText('Outline-' + format)
    await expect(page.locator('#tree .row')).toHaveCount(1)
    expect(readProject(await saved(page)).features[0]).toMatchObject({
      sketch: true,
      width: 62.5,
      length: 31.25,
    })
  }
})

test('Model Insert offers model files only and imports solids and meshes at full scale', async ({ page }) => {
  const tools = page.locator('#tools')
  await tools.getByRole('tab', { name: 'Insert', exact: true }).click()
  const picker = await choose(page, tools.locator('[data-act=import-model]'), 'Import')
  const accept = await picker.element().getAttribute('accept')
  expect(accept?.split(/,\s*/).sort().join(',')).toBe('.3mf,.dxf,.glb,.iges,.igs,.obj,.step,.stl,.stp,.svg')
  for (const format of ['iges', 'stl', 'obj', 'glb', '3mf'] as const) {
    await picker.setFiles(file('Bar-' + format + '.' + format, cad[format](box)))
    await expect(page.locator('#doc-name')).toHaveText('Bar-' + format)
    expect(cad.build(readProject(await saved(page)).features)!.volume).toBeCloseTo(box.volume, 6)
  }
})

test('dropping IGES imports a project and rejected files leave it intact', async ({ page }) => {
  const work = page.locator('#work')
  await work.drop({ files: file('Plate.IGS', cad.iges(box)) })
  await expect(page.locator('#doc-name')).toHaveText('Plate')
  const before = await saved(page)
  expect(cad.build(readProject(before).features)!.volume).toBeCloseTo(box.volume, 6)
  // A valid native project with an unsupported extension must not fall back to Open.
  await work.drop({ files: file('Other.xyz', Buffer.from(JSON.stringify(extrusion()))) })
  await expect(page.locator('#toast')).toContainText(/supported|choose|format/i)
  expect(await saved(page)).toBe(before)
  const picker = page.locator('#import-model')
  await picker.setInputFiles(file('Large.svg', Buffer.alloc(1_000_001)))
  await expect(page.locator('#toast')).toContainText('1 MB')
  expect(await saved(page)).toBe(before)
  await picker.setInputFiles(file('Broken.step', cad.step(box).slice(0, 16)))
  await expect(page.locator('#toast')).toContainText('STEP')
  await expect(page.locator('#project-tabs [role=tab]')).toHaveText(['Plate'])
  expect(await saved(page)).toBe(before)
})

test('dropping a model during an edit leaves the draft and saved document intact', async ({ page }) => {
  const original = extrusion()
  await openProject(page, original)
  const before = await saved(page)
  await page.locator('#tree .row').last().dblclick()
  const depth = page.getByRole('spinbutton', { name: 'Depth', exact: true })
  await depth.fill('3')
  await page.locator('#work').drop({ files: file('Other.step', cad.step(box)) })
  await expect(page.locator('#toast')).toContainText('Accept or cancel the current edit first')
  await expect(depth).toHaveValue('3')
  await expect(page.locator('#doc-name')).toHaveText(original.name)
  expect(await saved(page)).toBe(before)
})

test('command search imports a long filename safely and a multiple-file drop leaves the active tab alone', async ({
  page,
}) => {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Import model')
  const picker = await choose(
    page,
    page.getByRole('dialog').locator('[data-act=import-model]'),
    'Import model',
  )
  const stem = 'Guide '.padEnd(63, 'H')
  await picker.setFiles(file(stem + '📐.obj', cad.obj(box)))
  await expect(page.locator('#doc-name')).toHaveText(stem)
  const before = await saved(page)
  await page
    .locator('#work')
    .drop({ files: [file('Pin.step', cad.step(box)), file('Pin.obj', cad.obj(box))] })
  await expect(page.locator('#toast')).toContainText('one model at a time')
  expect(await saved(page)).toEqual(before)
  await expect(page.locator('#project-tabs [role=tab]')).toHaveCount(1)
})

test('keep exact STEP and DXF sources in their own tabs for explicit reimport', async ({ page }) => {
  const fileMenu = page.locator('header [data-menu=file]')
  const source = page.locator('[data-choice=save-source]')
  const tabs = page.locator('#project-tabs [role=tab]')
  for (const original of [file('Gauge.STP', cad.step(box)), file('Outline.dxf', cad.dxf(sketch))]) {
    await page.locator('#import-model').setInputFiles(original)
    await expect(page.locator('#doc-name')).toHaveText(original.name.split('.')[0])
    await fileMenu.click()
    await expect(source).toBeVisible({ timeout: 1500 })
    const pending = page.waitForEvent('download')
    await source.click()
    expect(await readFile(await (await pending).path())).toEqual(original.buffer)
    const count = await tabs.count()
    await fileMenu.click()
    await page.locator('[data-choice=reimport-source]').click()
    await expect(tabs).toHaveCount(count + 1)
    const doc = readProject(await saved(page))
    expect(doc.manufacturing).toBeUndefined()
    expect(doc.name).toBe(original.name.split('.')[0])
  }
  await tabs.first().click()
  await fileMenu.click()
  await expect(source).toContainText('STEP')
  await page.reload()
  await fileMenu.click()
  await expect(source).toHaveCount(0)
})
