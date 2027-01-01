import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

test('compare adaptive and fixed stepover on a split profile offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  await page.locator('#cam-import').setInputFiles('examples/cam/adaptive-profile.json')
  await page.locator('[data-manager="select:1"]').click()
  await page.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  async function download(id: string) {
    const pending = page.waitForEvent('download')
    await page.locator(id).click()
    return readFile(await (await pending).path(), 'utf8')
  }
  const [row] = JSON.parse(await download('#cam-download')).engagement
  expect(row.measured.mean_degrees).toBeLessThan(row.fixed.mean_degrees)
  const sheet = await download('#cam-review-sheet')
  expect(sheet).toContain('Fixed step')
  expect(sheet).toContain('Re-entries')
  expect(sheet).toContain('Recut')
  expect(sheet).toContain('Over target')
  await page.locator('summary').filter({ hasText: 'Setup and verification' }).click()
  await expect(page.locator('.review-details[open]')).toContainText('Fixed step')
  await page.locator('[name=engagement]').fill('181')
  await expect(page.locator('#cam-download')).toHaveCount(0)
  await page.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).toContainText(/engagement/i)
})
