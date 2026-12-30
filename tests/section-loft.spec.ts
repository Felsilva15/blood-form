import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
const sections = [
  feature({ name: 'Foot', sketch: true, width: 30, length: 20, z: 2 }),
  feature({ name: 'Neck', sketch: true, width: 16, length: 10, z: 14, x: 3 }),
  feature({ name: 'Collar', sketch: true, width: 24, length: 18, z: 20 }),
]
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
async function openLoft(page: Page) {
  await button(page, 'Search commands').click()
  await page.getByLabel('Search tools').fill('Loft through sketches')
  await button(page, 'Loft through sketches').click()
}

test('loft interpolates three sketches, validates changed sections, undoes and reloads', async ({ page }) => {
  await openProject(page, { ...empty(), name: 'Pedestal', features: sections })
  await openLoft(page)
  const accept = button(page, 'Accept')
  await expect(accept).toBeEnabled()
  await expect(page.locator('#properties')).not.toContainText('Intersect')
  const middle = page.getByLabel('Section 2', { exact: true })
  await middle.selectOption('3')
  await expect(accept).toBeDisabled()
  await middle.selectOption('2')
  await accept.click()
  expect((await saved(page)).features[3]).toMatchObject({ shell_kind: 26, profiles: [1, 2, 3] })
  await page.keyboard.press('Control+z')
  await expect(button(page, 'Loft through sketches 1')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(button(page, 'Loft through sketches 1')).toBeVisible()
  await page.reload()
  await button(page, 'Loft through sketches 1').dblclick()
  await expect(middle).toHaveValue('2')
  await expect(accept).toBeEnabled()
  await accept.click()
})
for (const operation of ['Cut', 'Intersect'])
  test('loft uses a subset of sketches to ' + operation, async ({ page }) => {
    await openProject(page, {
      ...empty(),
      name: 'Pocket',
      features: [feature({ name: 'Blank', width: 50, length: 50, depth: 24 }), ...sections],
    })
    await button(page, 'Foot').click()
    await button(page, 'Collar').click({ modifiers: ['ControlOrMeta'] })
    await openLoft(page)
    await expect(page.getByLabel('Section 2', { exact: true })).toHaveValue('4')
    await button(page, operation).click()
    await button(page, 'Accept').click()
    expect((await saved(page)).features[4]).toMatchObject({
      shell_kind: 26,
      profiles: [2, 4],
      cut: operation === 'Cut',
      intersect: operation === 'Intersect',
    })
  })
