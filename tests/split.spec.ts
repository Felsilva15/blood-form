import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { openProject } from './open-project.ts'
import { empty, feature } from '../src/project.ts'

test('a custom section previews and exports either half without changing history', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Diagonal split',
    features: [feature({ width: 20, length: 20, depth: 20 })],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await button('Section').click()
  await button('Custom').click()
  await field('Normal X').fill('1')
  await field('Normal Y').fill('1')
  await field('Normal Z').fill('0')
  await field('Position').fill('25')
  await expect(page.locator('#details')).toContainText('1 cm³')
  await button('Positive').click()
  await expect(page.locator('#details')).toContainText('7 cm³')
  for (const format of ['STEP', 'STL']) {
    const pending = page.waitForEvent('download')
    await page
      .locator('#properties')
      .getByRole('button', { name: 'Save ' + format })
      .click()
    const bytes = await readFile(await (await pending).path())
    if (format === 'STEP') expect(bytes.toString()).toContain('CLOSED_SHELL')
    else expect(bytes.length).toBe(84 + 50 * bytes.readUInt32LE(80))
  }
  await field('Normal X').fill('0')
  await field('Normal Y').fill('0')
  await expect(page.locator('#error')).toContainText('nonzero normal')
  await expect(page.locator('#properties').getByRole('button', { name: 'Save STEP' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('#details')).toContainText('8 cm³')
  await expect(page.locator('#tree .row')).toHaveCount(1)
})
