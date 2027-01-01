import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

const editor = (page: Page) => page.getByRole('textbox', { name: 'Request JSON' })
const run = (page: Page) => page.locator('[data-lab=run]').click()

async function review(page: Page) {
  await run(page)
  await expect(page.locator('#lab-result [role=alert]')).toHaveCount(0)
  const pending = page.waitForEvent('download')
  await page.locator('[data-lab=download]').click()
  return JSON.parse(await readFile(await (await pending).path(), 'utf8'))
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation', exact: true }).click()
  await page.locator('[data-act=cam-mesh]').click()
})

test('preserve duct openings, review opposing reach and expose an uncovered section', async ({ page }) => {
  const request = JSON.parse(await editor(page).inputValue())
  const report = await review(page)
  expect(report.port).toMatchObject({ complete: true, overlap: 2, uncut: 0 })
  await expect(page.locator('#lab-result .lab-loop')).toHaveCount(2)
  await expect(page.locator('#lab-result')).toContainText('Required overlap reached')
  request.port.reach_a = 3
  request.port.reach_b = 4
  await editor(page).fill(JSON.stringify(request))
  await expect(page.locator('#lab-result')).toBeHidden()
  const limited = await review(page)
  expect(limited.port).toMatchObject({ complete: false, uncut: 3 })
  await expect(page.locator('#lab-result')).toContainText('Insufficient reach')
})

test('review a repaired copy and prevent downloading a stale mesh after invalid edits', async ({ page }) => {
  await page.locator('[data-lab=repair]').click()
  const request = JSON.parse(await editor(page).inputValue())
  const repaired = await review(page)
  expect(repaired).toMatchObject({ welded: 1, flipped: 1, dropped: 2, filled: 1, closed: true })
  expect(repaired.volume).toBeCloseTo(40, 6)
  await expect(page.locator('#lab-result .lab-edge')).toHaveCount(4)
  expect(JSON.parse(await editor(page).inputValue())).toEqual(request)
  request.indices[0] = 999
  await editor(page).fill(JSON.stringify(request))
  await run(page)
  await expect(page.locator('#lab-result [role=alert]')).toContainText(/index/i)
  await expect(page.locator('[data-lab=download]')).toBeDisabled()
  await expect(page.locator('#lab-result .lab-edge')).toHaveCount(0)
})
