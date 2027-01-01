import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test('reopen a nested CAD setup, refuse a blocked lead, then regenerate a revised three-loop finish', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, readProject(await readFile('examples/cam/nested-plate.bloodform', 'utf8')))
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  const action = (key: string) => page.locator('[data-manager="' + key + '"]')
  await action('select:1').click()
  const lead = page.locator('#cam-manager-form [name=lead]')
  await expect(lead).toHaveValue(/^1(\.0+)?$/)
  await lead.fill('200')
  await action('generate').click()
  await expect(page.locator('#cam-manager-error')).toContainText(/lead/i)
  await expect(page.locator('#cam-download')).toHaveCount(0)
  await lead.fill('1.5')
  await action('generate').click()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  const pending = page.waitForEvent('download')
  await page.locator('#cam-download').click()
  const report = JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  expect(
    report.path.moves.filter((m: { kind: string; op: number }) => m.op === 1 && m.kind === 'plunge'),
  ).toHaveLength(3)
  expect(report.heights[120 * 240 + 72]).toBe(0)
  expect(report.heights[120 * 240 + 120]).toBe(-3)
  await action('save').click()
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  if (!(await page.locator('[data-act=cam-manager]').isVisible()))
    await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  await action('select:1').click()
  await expect(lead).toHaveValue('1.5')
})
