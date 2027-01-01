import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { type Project, readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

async function start(page: Page, doc: Project) {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  if (!(await page.locator('[data-act=cam-manager]').isVisible()))
    await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
}

async function save(page: Page) {
  await page.locator('[data-manager=save]').click()
  await expect(page.locator('#cam-manager-form')).toBeHidden()
  const next = page.waitForEvent('download')
  await page.locator('header .save').click()
  return readProject(await readFile(await (await next).path(), 'utf8'))
}

test('saved setup distinguishes edits, rejected generation and reopened CAD revisions', async ({ page }) => {
  const model = readProject(await readFile('examples/cam/raised-land.bloodform', 'utf8'))
  const job = await readFile('examples/cam/model.json', 'utf8')
  await start(page, { ...model, manufacturing: { version: 1, job, part: true } })
  const status = page.locator('#cam-revision')
  const preview = page.locator('#cam-canvas')
  const generate = page.locator('[data-manager=generate]')
  const depth = page.locator('[name="step_down"]')
  await expect(status).toContainText('No previous check')
  await generate.click()
  await expect(status).toContainText('Last valid')
  await expect(preview).toBeVisible()
  const previous = await status.locator('code').textContent()
  await page.locator('[name=kind]').selectOption('pocket')
  await expect(preview).toBeVisible()
  const grid = page.locator('[name=columns]')
  await grid.fill('32.5')
  await expect(status).toContainText('Incomplete setup')
  await expect(preview).toHaveCount(0)
  await grid.fill('32')
  await expect(status).toContainText('Inputs match')
  await expect(preview).toHaveCount(0)
  await generate.click()
  await expect(preview).toBeVisible()
  await depth.fill('0')
  await expect(status).toContainText('Setup inputs changed')
  await expect(preview).toHaveCount(0)
  await generate.click()
  await expect(page.locator('#cam-manager-error')).not.toBeEmpty()
  await expect(status.locator('code')).toHaveText(previous!)
  await expect(page.locator('#cam-download')).toHaveCount(0)
  await depth.fill('2.0')
  await expect(status).toContainText('Inputs match')
  const doc = await save(page)
  const before = doc.manufacturing!
  expect(before.id).toBeTruthy()
  expect(before.lastValid?.attached).toBe(true)
  expect(JSON.stringify(before)).not.toContain('moves')
  doc.name = 'Renamed document'
  doc.features[1].folder = 'Display only'
  await start(page, doc)
  await expect(status).toContainText('Inputs match')
  await expect(status.locator('code')).toHaveText(previous!)
  await expect(preview).toHaveCount(0)
  doc.features[1].width = 10
  await start(page, doc)
  await expect(status).toContainText('Part history changed')
  await expect(status.locator('code')).toHaveText(previous!)
  await expect(page.locator('#cam-download')).toHaveCount(0)
  const edited = await save(page)
  expect(edited.manufacturing?.id).toEqual(before.id)
  expect(edited.manufacturing?.lastValid?.design).not.toEqual(before.lastValid?.design)
  expect(edited.manufacturing?.lastValid?.inputs).toEqual(before.lastValid?.inputs)
  edited.manufacturing!.lastValid!.algorithm = 'stock-v0'
  await start(page, edited)
  await expect(status).toContainText('Simulation version changed')
})
