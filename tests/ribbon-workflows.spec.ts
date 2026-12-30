import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { empty, readProject } from '../src/project.ts'
import { pickPoint } from './fixture-picks.ts'
import { extrusion } from './fixtures.ts'
import { motionProject } from './motion-project.ts'
import { openProject } from './open-project.ts'

const action = (page: Page, id: string) => page.locator('#tools .ribbon-groups [data-act="' + id + '"]')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const saved = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))

async function category(page: Page, name: string) {
  const tab = page.locator('#tools [data-ribbon]').and(page.getByRole('tab', { name, exact: true }))
  await tab.click()
  await expect(page.locator('#tools [data-ribbon][aria-selected=true]')).toHaveText(name)
}

async function example(page: Page, id: number, name: string) {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(gallery.read(id, 3)))
  expect(doc.name).toBe(name)
  await openProject(page, doc)
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('Drawings opens templates on an empty project and exports both sheets of a reopened part', async ({
  page,
}) => {
  await category(page, 'Drawings')
  await expect(action(page, 'drawing-pdf')).toBeDisabled()
  await action(page, 'drawing-templates').click()
  await expect(page.getByRole('dialog')).toContainText('Drawing templates')
  await button(page, 'Close').click()

  await example(page, 316, 'Slide rail drawing set')
  await category(page, 'Drawings')
  await action(page, 'drawing-pdf').click()
  await expect(page.getByLabel('Sheet', { exact: true })).toHaveValue('all')
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Export PDF').click()])
  expect(await readFile(await file.path(), 'latin1')).toMatch(/\/Count 2[\s\S]*\(Shop\)[\s\S]*\(Outline\)/)
})

test('Model exposes sketch regions and the two independent jaw volumes', async ({ page }) => {
  await example(page, 445, 'Split fixture jaws')
  await category(page, 'Model')
  await action(page, 'sketch-regions').click()
  const form = page.locator('#regions-form')
  await expect(form.getByLabel('Include Left outline')).toBeVisible()
  await expect(form.getByLabel('Include Right outline')).toBeVisible()
  await button(page, 'Cancel').click()
  await action(page, 'body-targets').click()
  const stats = page.getByRole('dialog').locator('.stat')
  await expect(stats.filter({ hasText: 'Body 11 · Left jaw' }).locator('b')).toHaveText('2,400.0000 mm³')
  await expect(stats.filter({ hasText: 'Body 22 · Right jaw' }).locator('b')).toHaveText('3,400.0000 mm³')
})

test('Construct places a plane at a fraction of a selected helix', async ({ page }) => {
  await category(page, 'Construct')
  await expect(action(page, 'construct36')).toBeDisabled()
  await action(page, 'construct22').click()
  await field(page, 'Turns').fill('1.25')
  await button(page, 'Accept').click()
  await button(page, 'Helix 1').click()
  await action(page, 'construct36').click()
  await expect(page.getByLabel('Guide curve')).toHaveValue('1')
  await field(page, 'Fraction').fill('0.25')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[1]).toMatchObject({ datum: 36, reference: 1, edge_fraction: 0.25 })
})

test('Modify keeps the selected face when changing tabs and applies a signed offset', async ({ page }) => {
  await openProject(page, extrusion())
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await category(page, 'Modify')
  await action(page, 'modify47').click()
  await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
  await field(page, 'Distance').fill('-52')
  await expect(button(page, 'Accept')).toBeDisabled()
  await field(page, 'Distance').fill('-5.8')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('144 cm³')
  await page.keyboard.press('Control+z')
  await expect(page.locator('#tree .row')).toHaveCount(2)
})

test('Surface opens the selected UV boundary and rejects an edit that breaks the seam', async ({ page }) => {
  await example(page, 458, 'Parabolic wedge')
  await button(page, 'Curved roof').click()
  await category(page, 'Surface')
  await action(page, 'wire-trim').click()
  await expect(page.getByRole('dialog')).toContainText('Curved roof')
  await page.getByLabel('UV loops').fill('0,0 1,0 0,0.9')
  await button(page, 'Update trim').click()
  await expect(page.locator('#wire-issue')).toContainText('seam')
  await button(page, 'Cancel').click()
  await expect(page.locator('#tree').getByRole('button', { name: 'Sew sheets', exact: true })).toBeVisible()
})

test('Sheet Metal creates a channel and unfolds the accepted stock', async ({ page }) => {
  await category(page, 'Sheet Metal')
  await action(page, 'modify22').click()
  await expect(page.getByRole('spinbutton', { name: 'Web width', exact: true })).toHaveValue('60.00')
  await button(page, 'Accept').click()
  await category(page, 'Sheet Metal')
  await action(page, 'modify38').click()
  await button(page, 'Accept').click()
  expect((await saved(page)).features.map((feature) => feature.shell_kind)).toEqual([22, 31])
})

test('Weldments exports the selected coped tie as an individual solid', async ({ page }) => {
  await category(page, 'Weldments')
  await expect(action(page, 'weld-cut-list')).toBeDisabled()
  await example(page, 451, 'Coped column tie')
  await category(page, 'Weldments')
  await button(page, 'Tie').click()
  await action(page, 'weld-cut-list').click()
  await expect(page.getByRole('dialog')).toContainText('End coped to feature 1')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Export piece 1 STEP').click(),
  ])
  const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const piece = readProject(engine.importStep(await readFile(await file.path())))
  const part = engine.build(piece.features)!
  expect(part.topology).toMatchObject({ shells: 1, euler: 2 })
  expect(part.volume).toBeCloseTo(1680, 6)
})

test('Mold links the housing to the new plastic rule and the selected face', async ({ page }) => {
  await openProject(page, extrusion())
  await category(page, 'Mold')
  await action(page, 'modify37').click()
  await field(page, 'Wall thickness').fill('2')
  await field(page, 'Side clearance').fill('0.5')
  await button(page, 'Accept').click()
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await action(page, 'modify62').click()
  await expect(page.getByRole('combobox', { name: 'Plastic rule' })).toHaveValue('3')
  await field(page, 'Beam width').fill('8')
  await field(page, 'Pilot diameter').fill('4')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[3]).toMatchObject({
    shell_kind: 27,
    reference: 2,
    face: 1,
    reference_b: 3,
    width: 4,
    length: 8,
  })
})

test('Motion detects a collision between samples while Inspect checks the current assembly only', async ({
  page,
}) => {
  await openProject(page, await motionProject('Narrow travel stop'))
  await category(page, 'Motion')
  await action(page, 'joint-sweep').click()
  await page.getByLabel('Driver', { exact: true }).selectOption('1:1')
  await button(page, 'Run sweep').click()
  await expect(page.locator('#sweep-report')).toContainText('Interference between samples')
  await expect(page.locator('#sweep-report')).toContainText('17.25')
  await button(page, 'Done').click()
  await category(page, 'Inspect')
  await action(page, 'interference').click()
  await expect(page.getByRole('dialog')).toContainText('No interference detected across 2 active instances')
})

test('Manage exports the placed part and Components opens an independent copy', async ({ page }) => {
  await openProject(page, { ...extrusion(), name: 'Jaw', instances: [], material: 'Steel' })
  await openProject(page, { ...empty(), name: 'Chuck', start_in_assembly: true })
  await category(page, 'Components')
  await expect(action(page, 'open-component')).toBeDisabled()
  await category(page, 'Assemble')
  await action(page, 'insert').click()
  await page.locator('#properties [data-act="pick-tab0"]').click()
  await button(page, 'Accept').click()
  await category(page, 'Manage')
  const download = page.waitForEvent('download')
  await action(page, 'bom-export').click()
  expect(await readFile(await (await download).path(), 'utf8')).toContain('1,Jaw,Steel,1')
  await button(page, 'Jaw <1>').click()
  await category(page, 'Components')
  await action(page, 'open-component').click()
  await expect(page.locator('#doc-name')).toHaveText('Jaw')
  await expect(page.locator('#tree')).toContainText('Extrude 1')
  await expect(page.locator('footer').getByRole('tab', { name: 'Jaw', exact: true })).toHaveCount(2)
})
