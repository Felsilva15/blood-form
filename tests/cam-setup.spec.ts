import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const action = (page: Page, key: string) => page.locator(`[data-manager="${key}"]`)
const manager = (page: Page) => page.locator('[data-act="cam-manager"]')
const project = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Setup test',
    features: [feature({ width: 60, length: 40, depth: 10 })],
  })
  await switchWorkspace(page, 'Manufacturing')
  await manager(page).click()
})

test('import a job, assign a new tool, regenerate, undo, save and reopen', async ({ page }) => {
  const engine = await startEngine(await readFile('src/bloodform.wasm'))
  const form = page.locator('#cam-manager-form')
  const select = (field: string) => form.locator(`[name="${field}"]`)
  await page.locator('#cam-import').setInputFiles('examples/cam/plate.json')
  await expect(action(page, 'select:1')).toBeVisible()
  await action(page, 'select:1').click()
  await form.locator('summary').filter({ hasText: 'Tool ·' }).click()
  await action(page, 'new-tool').click()
  await expect(select('tool_id')).toHaveValue('1')
  await select('tool.plunge').fill('44')
  await action(page, 'generate').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  await select('tool.plunge').fill('45')
  await expect(page.locator('#cam-canvas')).toHaveCount(0)
  await action(page, 'up').click()
  await expect(action(page, 'select:0')).toContainText('Tool 1')
  await action(page, 'undo').click()
  await expect(action(page, 'select:1')).toContainText('Tool 1')
  await action(page, 'redo').click()
  await action(page, 'down').click()
  await action(page, 'save').click()
  await expect(form).toBeHidden()
  const doc = await project(page)
  expect(doc.manufacturing?.job).not.toContain('moves')
  const job = engine.readCamJob(doc.manufacturing!.job)
  expect(job.tools![0].plunge).toEqual(45)
  expect(job.fixtures).toHaveLength(1)
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  if (!(await manager(page).isVisible())) await switchWorkspace(page, 'Manufacturing')
  await manager(page).click()
  await expect(action(page, 'select:1')).toContainText('Tool 1')
  await action(page, 'generate').click()
  const pending = page.waitForEvent('download')
  await page.locator('#cam-download').click()
  const downloaded = JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  expect(downloaded).toEqual(engine.planCam(job))
  await form.locator('summary').filter({ hasText: 'Setup ·' }).click()
  await select('fixture.0.x').fill('30')
  await action(page, 'generate').click()
  await expect(page.locator('#cam-manager-error')).toContainText('fixture')
  await expect(page.locator('#cam-download')).toHaveCount(0)
})

test('a malformed import leaves the editor and existing project intact', async ({ page }) => {
  const before = await project(page)
  await page.locator('#cam-import').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"machine":"mill","machine":"lathe"}'),
  })
  await expect(page.locator('#cam-manager-error')).not.toBeEmpty()
  await action(page, 'close').click()
  expect(await project(page)).toEqual(before)
})

test('use one material-specific plunge override on a shared tool and reject stock changes', async ({
  page,
}) => {
  const form = page.locator('#cam-manager-form')
  const field = (name: string) => form.locator('[name="' + name + '"]')
  await page.locator('#cam-import').setInputFiles('examples/cam/plate.json')
  await action(page, 'select:1').click()
  await form.locator('summary').filter({ hasText: 'Tool ·' }).click()
  await field('cutting.plunge').fill('45')
  await field('cutting.material').fill('6061-T6')
  await action(page, 'generate').click()
  await expect(page.locator('#cam-manager-error')).toContainText('material')
  await expect(page.locator('#cam-download')).toHaveCount(0)
  await form.locator('summary').filter({ hasText: 'Setup ·' }).click()
  await field('material').fill('6061-T6')
  await action(page, 'generate').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  const next = page.waitForEvent('download')
  await page.locator('#cam-download').click()
  const report = JSON.parse(await readFile(await (await next).path(), 'utf8'))
  const plunge = (op: number) =>
    report.path.moves.find((m: { op: number; kind: string }) => m.op === op && m.kind === 'plunge').feed
  expect([plunge(0), plunge(1)]).toEqual([80, 45])
  await action(page, 'save').click()
  await expect(form).toBeHidden()
  const job = JSON.parse((await project(page)).manufacturing!.job)
  expect(job.tool.plunge).toBe(80)
  expect(job.operations[1].cutting.material).toBe(job.material)
  expect(job.operations[0].cutting).toBeUndefined()
})
