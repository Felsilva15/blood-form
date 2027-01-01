import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

test('flank samples review wall stock and backboring checks the neck and retained web', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation', exact: true }).click()
  await page.locator('[data-act=cam-strategy]').click()
  const action = (name: string) => page.locator(`[data-lab="${name}"]`)
  const editor = page.locator('#lab-form textarea')
  const report = page.locator('#lab-result')
  const review = async () => {
    await action('run').click()
    await expect(report).toBeVisible()
    const pending = page.waitForEvent('download')
    await action('download').click()
    return JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  }
  const wall = await review()
  await expect(report).toContainText('Residual stock')
  expect(wall.qualified).toBe(false)
  expect(wall.sections[0].actual).toBeCloseTo(0.2, 7)
  await expect(report.locator('tbody tr')).toHaveCount(wall.sections.length)
  await action('backbore').click()
  await expect(report).toHaveCount(0)
  const bore = await review()
  await expect(report).toContainText('Angle °')
  expect(bore.minimum).toBeCloseTo(0.5, 6)
  expect(bore.maximum).toBeLessThanOrEqual(0.01)
  const job = JSON.parse(await editor.inputValue())
  job.neck = 1.5
  await editor.fill(JSON.stringify(job))
  await expect(report).toBeHidden()
  await action('run').click()
  await expect(page.locator('#lab-form [role=alert]')).toContainText(/neck/i)
  await expect(action('download')).toHaveCount(0)
  await expect(editor).toHaveValue(JSON.stringify(job))
})
