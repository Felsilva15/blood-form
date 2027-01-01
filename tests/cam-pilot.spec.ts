import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test('verify a downloaded axis simulation and detect a changed mode offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, readProject(await readFile('examples/cam/reference-plate.bloodform', 'utf8')))
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  await page.locator('[data-manager=generate]').click()
  await page.locator('summary').filter({ hasText: 'Reference machine' }).click()
  const saved = page.waitForEvent('download')
  await page.locator('#pilot-export').click()
  const status = page.locator('#pilot-status')
  await expect(status).toContainText('2 tool loads')
  await expect(page.locator('#pilot-receipt')).toHaveCount(0)
  const download = await saved
  expect(download.suggestedFilename()).toMatch(/\.bfsim$/)
  const data = await readFile(await download.path(), 'utf8')
  for (const [text, expected] of [
    [data.replace('ABS', 'INC'), 'Invalid machine'],
    [data, 'Physical use unqualified'],
  ]) {
    await page.locator('#pilot-file').setInputFiles({
      name: 'sample.bfsim',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(text),
    })
    await expect(status).toContainText(expected)
    if (text !== data) await expect(page.locator('#pilot-receipt')).toHaveCount(0)
  }
  const receipt = page.waitForEvent('download')
  await page.locator('#pilot-receipt').click()
  const verified = JSON.parse(await readFile(await (await receipt).path(), 'utf8'))
  expect(verified.qualified).toBe(false)
  expect(verified.controller).toBe('unassigned')
  expect(verified.file_blake3).toMatch(/^[a-f0-9]{64}$/)
  expect(verified.file_bytes).toBe(Buffer.byteLength(data))
  expect(verified.loads).toBe(2)
  expect(verified.drift_mm).toBeLessThanOrEqual(verified.drift_limit_mm)
  expect(data.startsWith('(' + verified.profile + ' ' + verified.revision + ')')).toBe(true)
  await page.locator('#pilot-file').setInputFiles({
    name: 'tampered.bfsim',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(data.replace('ABS', 'INC')),
  })
  await expect(status).toContainText('Invalid machine')
  await expect(page.locator('#pilot-receipt')).toHaveCount(0)
})
