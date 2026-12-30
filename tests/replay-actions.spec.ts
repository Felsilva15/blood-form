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
const actions = (...actions: unknown[]) => JSON.stringify({ version: 1, actions })
async function replay(page: Page) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Replay actions')
  await expect(button(page, 'Replay actions')).toBeVisible({ timeout: 1400 })
  await button(page, 'Replay actions').click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('Twin roller carriage actions preview a complete transaction, require approval and replay after an undo', async ({
  page,
}) => {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(gallery.read(320, 3)))
  doc.start_in_assembly = true
  await openProject(page, doc)
  const before = await saved(page)
  await replay(page)
  const dialog = page.getByRole('dialog')
  const editor = page.getByLabel('Action list', { exact: true })
  const preview = button(page, 'Preview actions')
  const apply = button(page, 'Apply actions')
  const example = actions(
    { op: 'set', target: 1, params: { depth: 6 } },
    { op: 'instance', target: 2, params: { appearance: 'Graphite', x: -32 } },
    { op: 'instance', target: 3, params: { suppressed: true } },
  )
  await editor.fill(example)
  await expect(apply).toHaveCount(0)
  await preview.click()
  // 90 × 26 × 6 deck plus one 14 × 26 × 10 bolster and two 18 × 5 rollers.
  const total = 90 * 26 * 6 + 14 * 26 * 10 + 810 * Math.PI
  await expect(dialog).toContainText(
    total.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' mm³',
  )
  await expect(dialog.locator('canvas')).toBeVisible()
  expect(await saved(page)).toEqual(before)
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Save actions').click()])
  const raw = await readFile(await file.path(), 'utf8')
  expect(JSON.parse(raw)).toEqual(JSON.parse(example))
  await button(page, 'Cancel').click()
  expect(await saved(page)).toEqual(before)
  await replay(page)
  await dialog
    .locator('input[type=file]')
    .setInputFiles({ name: 'operate.json', mimeType: 'application/json', buffer: Buffer.from(raw) })
  await expect(editor).toHaveValue(raw)
  await preview.click()
  await apply.click()
  const accepted = await saved(page)
  expect(accepted.features[0].depth).toBe(6)
  expect(accepted.instances[1]).toMatchObject({ appearance: 'Graphite', x: -32 })
  expect(accepted.instances[2].suppressed).toBe(true)
  expect(accepted.components).toEqual(before.components)
  await page.locator('[data-act=undo]').click()
  expect(await saved(page)).toEqual(before)
  await replay(page)
  await expect(editor).toHaveValue(raw)
  await preview.click()
  await apply.click()
  expect(await saved(page)).toEqual(accepted)
  const [native] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const reopened = readProject(await readFile(await native.path(), 'utf8'))
  expect(reopened.features[0].depth).toBe(6)
  expect(reopened.instances).toEqual(accepted.instances)
  await page.locator('footer [data-act=add-studio]').click()
  await openProject(page, reopened)
  expect((await saved(page)).instances).toEqual(accepted.instances)
})

test('replay edits invalidate preview and failed geometry, invalid recipes and impossible targets preserve the last model', async ({
  page,
}) => {
  const doc = { ...empty(), name: 'Test stock', features: [feature({ width: 10, length: 10, depth: 10 })] }
  await openProject(page, doc)
  const before = await saved(page)
  await replay(page)
  const editor = page.getByLabel('Action list', { exact: true })
  const apply = button(page, 'Apply actions')
  const preview = button(page, 'Preview actions')
  const dialog = page.getByRole('dialog')
  const resize = { op: 'set', target: 1, params: { width: 20 } }
  await editor.fill(actions(resize))
  await preview.click()
  await expect(dialog).toContainText('2,000.0000 mm³')
  await expect(apply).toBeVisible()
  for (const input of [
    actions(resize, { op: 'set', target: 1, params: { depth: 0 } }),
    actions(resize, { op: 'set', target: 2, params: { depth: 4 } }),
    actions({ op: 'new', target: 0, params: { name: 'Other' } }),
    actions({ op: 'instance', target: 1, params: { appearance: 'Blue' } }),
    '{"version":2,"actions":[]}',
    '{"version":1,"actions":[]}',
    'not JSON',
  ]) {
    await editor.fill(input)
    await expect(apply).toHaveCount(0)
    await preview.click()
    await expect(dialog.locator('[role=alert]')).not.toBeEmpty()
    await expect(apply).toHaveCount(0)
    expect(await saved(page)).toEqual(before)
  }
  await page.keyboard.press('Escape')
  expect(await saved(page)).toEqual(before)
})

test('replay rejects a bad part edit even if the same list suppresses its only occurrence', async ({
  page,
}) => {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(gallery.read(320, 3)))
  doc.start_in_assembly = true
  await openProject(page, doc)
  const before = await saved(page)
  await replay(page)
  const editor = page.getByLabel('Action list', { exact: true })
  await editor.fill(
    actions(
      { op: 'set', target: 1, params: { depth: 0 } },
      { op: 'instance', target: 1, params: { suppressed: true } },
    ),
  )
  await button(page, 'Preview actions').click()
  await expect(page.getByRole('dialog').locator('[role=alert]')).not.toBeEmpty({ timeout: 1500 })
  await expect(button(page, 'Apply actions')).toHaveCount(0)
  expect(await saved(page)).toEqual(before)
})
