import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function search(page: Page, title: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(title)
  await button(page, title).click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
const look = 'Occurrence appearance'
const inspect = 'Inspect occurrence'
const configs = 'Assembly configurations'

test('appearance is reversible, optional in v1, and independent of BOM and source mass', async ({ page }) => {
  const at = { x: 0, y: 0, z: 0, angle: 0 }
  const pair: Project = {
    ...empty(),
    name: 'Two jaws',
    start_in_assembly: true,
    material: 'Steel',
    features: [feature({ width: 20, length: 10, depth: 4 })],
    instances: [
      { ...at, suppressed: true },
      { ...at, fixed: true },
      { ...at, x: 30 },
    ],
  }
  await openProject(page, pair)
  await expect(page.locator('#tools')).not.toContainText(look)
  const dialog = page.getByRole('dialog')
  const index = dialog.getByLabel('Instance', { exact: true })
  const finish = dialog.getByLabel('Display finish')
  await search(page, look)
  await expect(index.locator('option')).toHaveCount(2)
  await index.selectOption('2')
  await finish.selectOption('Brass')
  await button(page, 'Cancel').click()
  expect((await saved(page)).instances).toEqual(pair.instances)
  await search(page, look)
  await index.selectOption('2')
  await finish.selectOption('Brass')
  await button(page, 'Apply appearance').click()
  const changed = await saved(page)
  expect(changed.instances[2].appearance).toBe('Brass')
  expect(changed.instances[1].appearance).toBeUndefined()
  expect(changed.material).toBe('Steel')
  await page.locator('[data-act=undo]').click()
  expect((await saved(page)).instances).toEqual(pair.instances)
  await page.locator('[data-act=redo]').click()
  expect(await saved(page)).toEqual(changed)
  await search(page, inspect)
  await index.selectOption('2')
  await expect(dialog).toContainText('6.2800 g')
  await expect(dialog).toContainText('Brass')
  await expect(dialog).toContainText('Steel')
  await expect(dialog).toContainText('30.0000 · 0.0000 · 2.0000')
  await index.selectOption('1')
  await expect(dialog).not.toContainText('Brass')
  await button(page, 'Done').click()
  const [bom] = await Promise.all([page.waitForEvent('download'), search(page, 'Export BOM CSV')])
  expect(await readFile(await bom.path(), 'utf8')).toContain('Part 1,Steel,2')
  await search(page, configs)
  await page.getByLabel('Configuration name').fill('Finish')
  await button(page, 'Save configuration').click()
  await search(page, look)
  await index.selectOption('2')
  await expect(finish).toHaveValue('Brass')
  await finish.selectOption('source')
  await button(page, 'Apply appearance').click()
  expect((await saved(page)).instances).toEqual(pair.instances)
  await search(page, configs)
  await button(page, 'Apply Finish').click()
  expect((await saved(page)).instances).toEqual(changed.instances)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.assembly_configurations![0].instances).toEqual(changed.instances)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(pair.name)
  expect((await saved(page)).instances).toEqual(changed.instances)
})

test('Twin roller carriage inspection follows the active truck and reports its nested physical materials', async ({
  page,
}) => {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(gallery.read(320, 3)))
  doc.start_in_assembly = true
  await openProject(page, doc)
  const dialog = page.getByRole('dialog')
  await button(page, 'Truck <2>').click()
  await search(page, look)
  await expect(dialog.getByLabel('Instance', { exact: true })).toHaveValue('1')
  await dialog.getByLabel('Display finish').selectOption('Aluminum')
  await button(page, 'Apply appearance').click()
  await page.locator('[data-act=undo]').click()
  expect((await saved(page)).instances).toEqual(doc.instances)
  await page.locator('[data-act=redo]').click()
  doc.instances[1].appearance = 'Aluminum'
  expect((await saved(page)).instances).toEqual(doc.instances)
  await search(page, inspect)
  await expect(dialog.getByLabel('Instance', { exact: true })).toHaveValue('1')
  await expect(dialog).toContainText('Mixed')
  await expect(dialog).toContainText('Aluminum')
  await expect(dialog).toContainText('−29.0000 · 0.0000 · 10.0000')
  await dialog.getByLabel('Instance', { exact: true }).selectOption('2')
  await expect(dialog).toContainText('29.0000 · 0.0000 · 10.0000')
  await expect(dialog).not.toContainText('Aluminum')
  await button(page, 'Done').click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const reopened = readProject(await readFile(await file.path(), 'utf8'))
  expect(reopened.instances).toEqual(doc.instances)
  expect(reopened.components).toEqual(doc.components)
  await page.locator('footer [data-act=add-studio]').click()
  await openProject(page, reopened)
  expect((await saved(page)).instances).toEqual(doc.instances)
  await page.locator('#open').setInputFiles({
    name: 'future.bloodform',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(JSON.stringify({ ...doc, version: 2 })),
  })
  await expect(page.locator('#toast')).toContainText('valid BloodForm v1 project')
  expect((await saved(page)).instances).toEqual(doc.instances)
})
