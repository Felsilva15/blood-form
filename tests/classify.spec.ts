import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openProject } from './open-project.ts'
import { empty, feature } from '../src/project.ts'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function inspect(p: Page) {
  await button(p, 'Search commands').click()
  await p.getByLabel('Search tools').fill('classify')
  await button(p, 'Classify points').click()
  await expect(p.getByRole('heading', { name: 'Classify points' })).toBeVisible()
  return p.locator('dialog')
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('classify a selected midpoint, bore center and rim point without changing history', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Inspection',
    features: [
      feature({ name: 'Bushing', shape: 8, width: 10, length: 4, depth: 12 }),
      feature({ name: 'Bore center', datum: 3, z: 6 }),
      feature({ name: 'Gauge stop', datum: 3, x: -8, z: 6 }),
      feature({ name: 'Midpoint', datum: 10, reference: 2, reference_b: 3 }),
      feature({ name: 'Rim point', datum: 3, x: 3, y: 4, z: 6 }),
    ],
  })
  await button(page, 'Midpoint').click()
  await button(page, 'Bore center').click({ modifiers: ['Shift'] })
  await button(page, 'Rim point').click({ modifiers: ['Shift'] })
  const dialog = await inspect(page)
  await expect(dialog).toContainText('Analytic')
  await expect(dialog).toContainText(
    /Midpoint\s*Inside.*−1.0000 mm.*X −5.0000.*Bore center\s*Outside.*2.0000 mm.*Rim point\s*Boundary.*0.0000 mm/s,
  )
  await expect(dialog).toContainText('X 3.0000 · Y 4.0000 · Z 6.0000')
  await button(page, 'Done').click()
  await expect(dialog).not.toBeVisible()
  await expect(page.locator('#tree .row')).toHaveCount(5)
  await button(page, 'Gauge stop').dblclick()
  await page.getByRole('spinbutton', { name: 'Origin X' }).fill('-12')
  await button(page, 'Accept').click()
  await button(page, 'Midpoint').click()
  await expect(await inspect(page)).toContainText(/Midpoint\s*Outside.*1.0000 mm/s)
  await page.keyboard.press('Escape')
  await page.locator('header [data-act=undo]').click()
  await button(page, 'Midpoint').click()
  await expect(await inspect(page)).toContainText(/Midpoint\s*Inside.*−1.0000 mm/s)
})

test('guide invalid selections and distinguish faceted world-space results', async ({ page }) => {
  await expect(await inspect(page)).toContainText('Create a solid')
  await page.keyboard.press('Escape')
  await openProject(page, {
    ...empty(),
    name: 'Reference',
    features: [
      feature({ name: 'Stock', width: 12, length: 6, depth: 8 }),
      feature({ name: 'Front gauge', datum: 3, support: 1, x: 2, y: 5, z: 4 }),
    ],
  })
  await button(page, 'Stock').click()
  await button(page, 'Front gauge').click({ modifiers: ['Shift'] })
  await expect(await inspect(page)).toContainText('Select one or more active construction points')
  await button(page, 'Done').click()
  await button(page, 'Front gauge').click()
  const dialog = await inspect(page)
  await expect(dialog).toContainText('Faceted')
  await expect(dialog).toContainText('X 2.0000 · Y −3.0000 · Z 5.0000')
})
