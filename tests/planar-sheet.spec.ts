import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { empty, feature } from '../src/project.ts'

test('search creates, edits and exports linked planar sheets with no starting solid', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const row = (name: string) => page.locator('#tree .row').filter({ hasText: name })
  async function search(name: string) {
    await button('Search commands').click()
    await page.getByPlaceholder('Search tools…').fill(name)
    await button(name).click()
  }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Sheet test',
    features: [feature({ name: 'Outline', sketch: true, width: 40, length: 24 })],
  })
  await row('Outline').click()
  await search('Planar surface')
  await expect(page.getByLabel('Sheet source')).toHaveValue('1')
  await field('Extension').fill('-12')
  await expect(button('Accept')).toBeDisabled()
  await field('Extension').fill('2')
  await button('Accept').click()
  await expect(page.locator('[data-region="1"]')).toBeVisible()
  await row('Planar surface 1').click()
  await search('Offset surface')
  await expect(field('Offset')).toHaveValue('5.00')
  await button('Accept').click()
  await row('Offset surface 2').click()
  await search('Extend surface')
  await expect(field('Extension')).toHaveValue('1.00')
  await button('Accept').click()
  await page.reload()
  await expect(page.locator('[data-region="3"]')).toBeVisible()
  await row('Extend surface 3').dblclick()
  await expect(page.getByLabel('Sheet source')).toHaveValue('3')
  await field('Extension').fill('3')
  await button('Accept').click()
  await row('Extend surface 3').click()
  const pending = page.waitForEvent('download')
  await search('Export surface STEP')
  const file = await pending
  expect(file.suggestedFilename()).toBe('Extend surface 3.step')
  const data = await readFile(await file.path(), 'utf8')
  expect(data).toContain('=OPEN_SHELL(')
  expect(data).toContain("=CARTESIAN_POINT('',(25.0,17.0,5.0))")
  expect(data).not.toContain('=CLOSED_SHELL(')
})
