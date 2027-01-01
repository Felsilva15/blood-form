import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

async function download(page: Page, id: string) {
  const pending = page.waitForEvent('download')
  await page.locator(id).click()
  return readFile(await (await pending).path(), 'utf8')
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, readProject(await readFile('examples/cam/mold.bloodform', 'utf8')))
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
})

test('ball cutter follows a drafted CAD target and reports the edited scallop limit', async ({ page }) => {
  const form = page.locator('#cam-manager-form')
  const scallop = form.locator('[name=scallop]')
  await expect(scallop).toHaveValue('0.055')
  await form.locator('summary').filter({ hasText: 'Tool ·' }).click()
  await expect(form.locator('[name="tool.ball"]')).toHaveValue('true')
  await scallop.fill('0.045')
  await form.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  const report = JSON.parse(await download(page, '#cam-download'))
  expect(report.surface.cusp).toBeGreaterThan(0)
  expect(report.surface.cusp).toBeLessThanOrEqual(0.045)
  expect(report.setup.job.operations[0].scallop).toEqual(0.045)
  expect(report.comparison).toEqual('relief tiles')
  expect(await download(page, '#cam-review-sheet')).toContain('Nominal cusp')
  await scallop.fill('-1')
  await expect(page.locator('#cam-download')).toHaveCount(0)
  await form.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).not.toBeEmpty()
  await expect(page.locator('#cam-canvas')).toHaveCount(0)
})

test('a smaller cutter skips cleared stock and exposes a separate cleanup checkpoint', async ({ page }) => {
  await page.locator('#cam-import').setInputFiles('examples/cam/cleanup.json')
  await page.locator('[data-manager="select:1"]').click()
  await page.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  const report = JSON.parse(await download(page, '#cam-download'))
  const [pass] = report.engagement
  expect(pass.skipped_mm).toBeGreaterThan(pass.cut_mm)
  expect(report.checkpoints).toHaveLength(2)
  await page.locator('#cam-jump').selectOption(String(report.checkpoints[1].at))
  await expect(page.locator('#cam-step')).toHaveValue(String(report.checkpoints[1].at))
  expect(await download(page, '#cam-review-sheet')).toContain('Stock-aware milling')
})

test('paired mold guides generate transverse flowlines and reject a reversed patch', async ({ page }) => {
  const form = page.locator('#cam-manager-form')
  await page.locator('#cam-import').setInputFiles('examples/cam/flowlines.json')
  await expect(form.locator('[data-manager="select:0"]')).toContainText('Transverse flowlines')
  await form.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  const result = JSON.parse(await download(page, '#cam-download'))
  expect(result.setup.job.operations[0].points).toHaveLength(6)
  expect(result.surface.cusp).toBeLessThanOrEqual(0.045)
  expect(result.max_overcut).toBeLessThan(1e-7)
  const points = form.locator('[name=points]')
  await points.fill('1,1\n10,4\n21,1\n2,10\n13,13\n2,10')
  await form.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).toContainText('fold')
  await expect(page.locator('#cam-download')).toHaveCount(0)
})
