import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

test('simulate changing tool axes, then load a rotary seam offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation' }).click()
  await page.locator('[data-act=cam-guide]').click()
  const run = page.locator('[data-lab=run]')
  await run.click()
  await expect(page.locator('#lab-result')).toContainText('maximum center error')
  await page.locator('#lab-file').setInputFiles('examples/cam/wrap.json')
  await expect(page.locator('#lab-form textarea')).toHaveValue(/wrap/)
  await run.click()
  const wait = page.waitForEvent('download')
  await page.locator('[data-lab=download]').click()
  const packet = JSON.parse(await readFile(await (await wait).path(), 'utf8'))
  expect(packet.moves[2].c).toBeGreaterThan(180)
  expect(packet.qualified).toBe(false)
})
