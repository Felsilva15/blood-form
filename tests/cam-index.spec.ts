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

test('indexed slot example shows all three stock sections and reports locked feed segments', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation' }).click()
  await page.locator('[data-act=cam-workcell]').click()
  await page.locator('[data-lab=slot]').click()
  const edit = page.locator('#lab-form textarea')
  const request = JSON.parse(await edit.inputValue())
  expect(request).toEqual(JSON.parse(await readFile('examples/cam/indexed-slot.json', 'utf8')))
  const run = page.locator('[data-lab=run]')
  await run.click()
  const result = page.locator('#lab-result')
  await expect(result).toContainText('80 × 80 × 80 cells')
  await expect(result.locator('figure svg')).toHaveCount(3)
  for (const path of await result.locator('figure path').all()) await expect(path).toHaveAttribute('d', /^M/)
  await result.locator('summary').click()
  await expect(result.locator('tbody tr').filter({ hasText: 'feed' })).toHaveCount(2)
  const pending = page.waitForEvent('download')
  await page.locator('[data-lab=download]').click()
  const saved = JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  expect(saved.removed_hex).toHaveLength(128000)
  expect(saved.moves[4].kind).toBe('feed')
  request.cuts[0].points[0].y = 0
  await edit.fill(JSON.stringify(request))
  await run.click()
  await expect(page.locator('#lab-form [role=alert]')).toContainText('Collapsed')
  await expect(page.locator('#lab-result')).toHaveCount(0)
})
