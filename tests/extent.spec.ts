import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 2500 })
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
test('linked extrude switches plane or point and preserves the regular depth workflow', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Extents',
    features: [
      feature({ name: 'Stop plane', datum: 1, z: 8 }),
      feature({ name: 'Locator', datum: 3, z: 15 }),
      feature({ name: 'Off axis', datum: 1, support: 1, z: 6 }),
      feature({ name: 'Footprint', sketch: true, width: 10, length: 10 }),
    ],
  })
  await button(page, 'Footprint').click()
  await choose(page, 'Extrude to reference')
  const end = page.getByLabel('End reference')
  await expect(button(page, 'Accept')).toBeDisabled()
  await end.selectOption('2')
  await expect(button(page, 'Accept')).toBeEnabled()
  await page.getByLabel('Starting offset').fill('3')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[4]).toMatchObject({ profile: 4, reference_b: 2, z: 3 })
  await expect(page.locator('#details')).toContainText('1.2 cm³')
  await page.reload()
  await button(page, 'Extrude to reference 1').dblclick()
  await expect(end).toHaveValue('2')
  await end.selectOption('1')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('0.5 cm³')
  await button(page, 'Footprint').click()
  await button(page, 'Extrude').click()
  await expect(page.getByLabel('Depth', { exact: true })).toBeVisible()
  await button(page, 'Cancel (Esc)').click()
})
test('linked pocket follows the floor on reload and undo', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Recess',
    features: [
      feature({ name: 'Plate', width: 20, length: 20, depth: 10 }),
      feature({ name: 'Floor', datum: 1, z: 4 }),
      feature({ name: 'Outline', sketch: true, width: 10, length: 10, reference: 1, face: 1 }),
    ],
  })
  await button(page, 'Outline').click()
  await choose(page, 'Pocket to reference')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[3]).toMatchObject({ profile: 3, reference_b: 2, cut: true })
  await page.reload()
  await expect(page.locator('#details')).toContainText('3.4 cm³')
  await button(page, 'Floor').dblclick()
  await page.getByLabel('Offset', { exact: true }).fill('6')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('3.6 cm³')
  await page.getByRole('button', { name: /^Undo / }).click()
  await expect(page.locator('#details')).toContainText('3.4 cm³')
})
