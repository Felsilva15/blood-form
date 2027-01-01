import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

const action = (page: Page, name: string) => page.locator('[data-lab="' + name + '"]').click()
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation' }).click()
})

test('inspect a plate and reject an unexpected contact after editing', async ({ page }) => {
  await page.locator('[data-act=cam-probe]').click()
  await action(page, 'run')
  await expect(page.locator('#lab-result')).toContainText('No offset applied')
  await expect(page.locator('#lab-result li')).toHaveCount(2)
  const form = page.locator('#lab-form textarea')
  const job = JSON.parse(await form.inputValue())
  job.surfaces[0].height = 6
  await form.fill(JSON.stringify(job))
  await action(page, 'run')
  await expect(page.locator('#lab-form [role=alert]')).toContainText('Early contact')
  await expect(page.locator('[data-lab=download]')).toHaveCount(0)
})

test('review a resolved CAD process and invalidate the acknowledgment after a feature change', async ({
  page,
}) => {
  await page.locator('[data-act=cam-process]').click()
  await action(page, 'run')
  const result = page.locator('#lab-result')
  await expect(result).toContainText('Mounts')
  await expect(result).toContainText('Tray')
  const inputs = page.waitForEvent('download')
  await action(page, 'export')
  await inputs
  await expect(result).toContainText('unclassified samples')
  await action(page, 'approve')
  await expect(result).toContainText('Simulation acknowledged')
  const pending = page.waitForEvent('download')
  await action(page, 'download')
  const saved = JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  expect(saved.approved).toBe(true)
  const form = page.locator('#lab-form textarea')
  const job = JSON.parse(await form.inputValue())
  expect(saved.revision).toBe(job.approval)
  job.features[1].depth = 3
  await form.fill(JSON.stringify(job))
  await action(page, 'run')
  await expect(page.locator('#lab-form [role=alert]')).toContainText('stale')
  delete job.approval
  await form.fill(JSON.stringify(job))
  await action(page, 'run')
  await expect(result).toContainText('Review the resolved operations')
})

test('a valid file from another simulation cannot replace an edited probe request', async ({ page }) => {
  await page.locator('[data-act=cam-probe]').click()
  const editor = page.locator('#lab-form textarea')
  const draft = JSON.parse(await editor.inputValue())
  draft.feed = 45
  await editor.fill(JSON.stringify(draft))
  await page.locator('#lab-file').setInputFiles('examples/cam/guide.json')
  const error = page.locator('#lab-form [role=alert]')
  await expect(error).toContainText('different simulation')
  await expect(editor).toHaveValue(JSON.stringify(draft))
  await editor.fill(JSON.stringify({ ...draft, feed: 40 }))
  await expect(error).toBeEmpty()
})

test('reuse the reviewed recipe on a changed open part without carrying approval', async ({ page }) => {
  const plate = JSON.parse(await readFile('examples/cam/linked-plate.bloodform', 'utf8'))
  plate.features[1].depth = 3
  plate.features[2].dx = 44
  await page.locator('#open').setInputFiles({
    name: 'edited.bloodform',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(JSON.stringify(plate)),
  })
  await expect(page.locator('#doc-name')).toHaveText(plate.name)
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation' }).click()
  await page.locator('[data-act=cam-process]').click()
  await action(page, 'run')
  await action(page, 'approve')
  const result = page.locator('#lab-result')
  await expect(result).toContainText('Simulation acknowledged')
  const field = page.locator('#lab-form textarea')
  const accepted = JSON.parse(await field.inputValue())
  await expect(page.locator('[data-lab=part]')).toBeVisible({ timeout: 1500 })
  await action(page, 'part')
  await expect(result).toHaveCount(0)
  const revised = JSON.parse(await field.inputValue())
  expect(revised.approval).toBeFalsy()
  expect(revised.features[1].depth).toBe(3)
  expect(revised.features[2].dx).toBe(44)
  expect(revised.tools).toEqual(accepted.tools)
  await action(page, 'run')
  await expect(result).toContainText('Review the resolved operations')
  const pending = page.waitForEvent('download')
  await action(page, 'download')
  const review = JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  expect(review.revision).not.toEqual(accepted.approval)
  expect(review.approved).toBe(false)
  expect(review.report.heights[80 * 240 + 120]).toBe(-3)
  expect(review.report.heights[24 * 240 + 32]).toBe(-10)
})
