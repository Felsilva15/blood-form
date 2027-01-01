import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

test('prepare a directed arc boundary, compare a Bezier trace and reject an open inside contour', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation', exact: true }).click()
  await page.locator('[data-act=cam-chain]').click()
  const action = (name: string) => page.locator(`[data-lab="${name}"]`)
  const editor = page.locator('#lab-form textarea')
  const result = page.locator('#lab-result')
  const review = async () => {
    await action('run').click()
    await expect(result.locator('polyline')).toHaveCount(1)
    const pending = page.waitForEvent('download')
    await action('download').click()
    return JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  }
  const area = await review()
  expect(area.closed).toBe(true)
  expect(area.orientation).toEqual('ccw')
  expect(area.points[0]).toMatchObject({ x: 6, y: 6 })
  expect(Math.abs(area.area - 320 - 32 * Math.PI)).toBeLessThan(1)
  expect(area.report.removed).toBeGreaterThan(0)
  await expect(result).toContainText('Counterclockwise')
  await action('bezier').click()
  await expect(result).toHaveCount(0)
  const trace = await review()
  expect(trace.closed).toBe(false)
  expect(trace.points[Math.floor(trace.points.length / 2)]).toMatchObject({ x: 18, y: 18 })
  const job = JSON.parse(await editor.inputValue())
  job.mode = 'inside'
  await editor.fill(JSON.stringify(job))
  await expect(result).toBeHidden()
  await action('run').click()
  await expect(page.locator('#lab-form [role=alert]')).toContainText(/closed/i)
  await expect(action('download')).toHaveCount(0)
  await expect(editor).toHaveValue(JSON.stringify(job))
})
