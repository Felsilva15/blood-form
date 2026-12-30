import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openProject } from './open-project.ts'
import { empty, feature } from '../src/project.ts'

test('measure clearances through search using a unique or selected pair', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const p = { x: 0, y: 0, z: 0, angle: 0 }
  const doc = {
    ...empty(),
    name: 'Stock',
    start_in_assembly: true,
    features: [feature({ width: 10, length: 6, depth: 2 })],
    instances: [p, { ...p, x: 15 }],
  }
  const measure = async () => {
    await page.getByRole('button', { name: 'Search commands' }).click()
    await page.getByPlaceholder('Search tools…').fill('clearance')
    await page.getByRole('button', { name: 'Minimum distance (clearance)' }).click()
  }
  await openProject(page, doc)
  await measure()
  const dialog = page.locator('dialog')
  await expect(dialog).toContainText('5.0000 mm')
  await expect(dialog).toContainText('Instance 1')
  await expect(dialog).toContainText('Instance 2')
  await page.keyboard.press('Escape')
  await openProject(page, { ...doc, name: 'Three', instances: [...doc.instances, { ...p, x: 35 }] })
  await measure()
  await expect(page.locator('#toast')).toContainText('Select two')
  const rows = page.locator('#tree .row')
  await rows.first().click()
  await rows.last().click({ modifiers: ['Shift'] })
  await measure()
  await expect(dialog).toContainText('25.0000 mm')
  await expect(dialog).toContainText('Instance 3')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).not.toBeVisible()
})
