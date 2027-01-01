import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

test('offline shared 3D stock, input edits and obstructed index', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation' }).click()
  await page.locator('[data-act=cam-workcell]').click()
  const run = page.locator('[data-lab=run]')
  await run.click()
  await expect(page.locator('#lab-result')).toContainText('Shared stock')
  const pending = page.waitForEvent('download')
  await page.locator('[data-lab=download]').click()
  const packet = JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  expect(packet.cuts).toHaveLength(2)
  const edit = page.locator('#lab-form textarea')
  const sample = JSON.parse(await edit.inputValue())
  sample.fixtures = [{ x: 2, y: 2, z: 185, width: 3, length: 3, height: 5 }]
  await edit.fill(JSON.stringify(sample))
  await expect(page.locator('#lab-result')).toBeHidden()
  await run.click()
  await expect(page.locator('#lab-form [role=alert]')).toContainText('Index envelope')
  await page.locator('#lab-file').setInputFiles('examples/cam/indexed.json')
  await expect(page.locator('#lab-form [role=alert]')).toBeEmpty()
  await run.click()
  await expect(page.locator('#lab-result')).toContainText('Shared stock')
})
