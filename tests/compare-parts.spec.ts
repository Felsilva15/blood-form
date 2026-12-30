import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('compare against an open tab and an earlier history step without changing the live part', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const block = feature({ name: 'Stock', width: 20, length: 12, depth: 5 })
  const window = feature({ name: 'Window', width: 6, length: 4, cut: true, through: true })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const stored = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  await openProject(page, { ...empty(), name: 'Original', features: [{ ...block, x: 20 }] })
  await openProject(page, { ...empty(), name: 'Updated', features: [block, window] })
  const before = await stored()
  await button('Search commands').click()
  await page.getByLabel('Search tools').fill('Compare parts')
  await button('Compare parts').click()
  const select = page.getByLabel('Reference part', { exact: true })
  await expect(select.locator('option:checked')).toContainText('Original')
  await button('Compare').click()
  const report = page.locator('#compare-report')
  await expect(report).toContainText('Shared0.0000 mm³')
  await expect(report).toContainText('Added1,080.0000 mm³')
  await select.selectOption('row:1')
  await expect(report).toBeEmpty()
  await button('Compare').click()
  await expect(report).toContainText('Shared1,080.0000 mm³')
  await expect(report).toContainText('Removed120.0000 mm³')
  await expect(report).toContainText('Added0.0000 mm³')
  await expect(report).toContainText('Net change−120.0000 mm³')
  await button('Done').click()
  await expect(page.locator('#doc-name')).toHaveText('Updated')
  expect(await stored()).toBe(before)
  await expect(page.locator('#tree .row')).toHaveCount(2)
})
