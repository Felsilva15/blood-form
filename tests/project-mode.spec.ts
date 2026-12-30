import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject, empty, feature, type Project } from '../src/project.ts'
import { openProject, switchWorkspace, workspacePicker } from './open-project.ts'

const part = {
  ...empty(),
  name: 'Pair',
  features: [feature({ width: 16, length: 8, depth: 4 })],
  instances: [
    { x: 0, y: 0, z: 0, angle: 0 },
    { x: 24, y: 0, z: 0, angle: 45, parent: 1, angle_y: 28 },
  ],
}

async function save(page: Page): Promise<Project> {
  const saved = page.waitForEvent('download')
  await page.locator('header .save').click()
  return JSON.parse(await readFile(await (await saved).path(), 'utf8'))
}
async function openFresh(page: Page, doc: Project) {
  // Remove the launch tab's autosave so the file alone selects the mode.
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, doc)
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})
test('gallery assembly files open with their complete set of linked instances', async ({ page }) => {
  const kernel = await galleryKernel(await readFile('src/bloodform.wasm'))
  let id = 0
  for (const { rows } of kernel.batches()) {
    for (const row of rows) {
      if (row.title === 'Fastened pair') {
        const doc = readProject(new TextDecoder().decode(kernel.read(id, 3)))
        await openProject(page, doc)
        await expect(workspacePicker(page).locator('span')).toHaveText('Assemble')
        await expect(page.locator('#tree .row')).toHaveCount(2)
        await expect(page.locator('.mates button')).toHaveText('Fastened · 2 to 1')
        return
      }
      id++
    }
  }
  throw new Error('Missing Fastened pair gallery fixture')
})
test('saving in Assemble reopens the assembly while legacy Model files keep their sparse format', async ({
  page,
}) => {
  await openProject(page, part)
  await expect(workspacePicker(page).locator('span')).toHaveText('Model')
  const model = await save(page)
  expect(model).not.toHaveProperty('start_in_assembly')
  await switchWorkspace(page, 'Assemble')
  const assembly = await save(page)
  expect(assembly.instances).toEqual(part.instances)
  await openFresh(page, assembly)
  await expect(workspacePicker(page).locator('span')).toHaveText('Assemble')
  await expect(page.locator('#tree .row')).toHaveCount(2)
})
test('saving a Model view from an assembly-first file opens in Model and retains placements', async ({
  page,
}) => {
  await openProject(page, { ...part, start_in_assembly: true })
  await switchWorkspace(page, 'Model')
  const model = await save(page)
  expect(model.instances).toEqual(part.instances)
  await openFresh(page, model)
  await expect(workspacePicker(page).locator('span')).toHaveText('Model')
  expect(model).not.toHaveProperty('start_in_assembly')
  await switchWorkspace(page, 'Assemble')
  await expect(page.locator('#tree .row')).toHaveCount(2)
})

for (const mode of ['Model', 'Assemble'] as const) {
  test('single-tab autosave restores ' + mode + ' after a workspace-only change', async ({ page }) => {
    const initial = mode === 'Model' ? 'Assemble' : 'Model'
    await openProject(page, mode === 'Model' ? { ...part, start_in_assembly: true } : part)
    const stored = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
    const before = await stored()
    await switchWorkspace(page, mode)
    await page.reload()
    await expect(page.locator('#doc-name')).toHaveText(part.name)
    await expect(workspacePicker(page).locator('span')).toHaveText(mode)
    await expect(page.locator('#project-tabs [role=tab]')).toHaveCount(1)
    await expect(page.locator('#tree .row')).toHaveCount(mode === 'Model' ? 1 : 2)
    await switchWorkspace(page, initial)
    expect(await stored()).toBe(before)
  })
}

test('Recent and Recover recognize the same assembly tab after restoring a workspace override', async ({
  page,
}) => {
  await openProject(page, part)
  await switchWorkspace(page, 'Assemble')
  await save(page)
  await page.reload()
  const home = page.locator('header [data-act=home-screen]')
  const screen = page.locator('#home-screen')
  await home.click()
  await screen.locator('.home-recent').getByRole('button', { name: part.name, exact: true }).click()
  await expect(workspacePicker(page).locator('span')).toHaveText('Assemble')
  const tabs = page.locator('#project-tabs [role=tab]')
  await expect(tabs).toHaveCount(1)
  await home.click()
  await screen.locator('[data-act=home-new]').click()
  await screen.locator('[data-act=home-part]').click()
  await expect(tabs).toHaveCount(2)
  await home.click()
  await screen.locator('[data-act=home-recover]').click()
  await expect(page.locator('#doc-name')).toHaveText(part.name)
  await expect(workspacePicker(page).locator('span')).toHaveText('Assemble')
  await expect(tabs).toHaveCount(2)
})
