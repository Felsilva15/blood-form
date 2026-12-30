import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const p = (x: number, y: number, z = 0) => ({ x, y, z })
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
async function inspect(page: Page, name: string) {
  await btn(page, name).click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Curvature')
  await btn(page, 'Curvature analysis').click({ timeout: 4000 })
  await expect(page.getByRole('heading', { name: 'Curvature analysis' })).toBeVisible()
  return page.locator('#curvature-values')
}
const guide = feature({ datum: 23, name: 'Crown', rail: [p(10, 0, 9), p(20, 0, 9), p(30, 0)] })
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('the read-only panel reports signed principal directions at new UV positions', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Saddle',
    features: [
      guide,
      feature({ name: 'Valley', datum: 23, rail: [p(0, 8, -3.6), p(0, 16, -3.6), p(0, 24)] }),
      feature({ name: 'Panel', datum: 29, profiles: [1, 2] }),
    ],
  })
  const before = await saved(page)
  const result = await inspect(page, 'Panel')
  await expect(result).toContainText('+0.037500 mm⁻¹')
  await expect(result).toContainText('−0.060000 mm⁻¹')
  await expect(result).toContainText('26.6667 mm')
  await expect(result).toContainText('−0.002250 mm⁻²')
  await expect(result).toContainText('Direction 2')
  await page.getByLabel('U parameter').fill('0.25')
  await expect(result).toBeEmpty()
  await page.getByLabel('V parameter').fill('0.75')
  await page.getByRole('dialog').getByRole('button', { name: 'Measure' }).click()
  await expect(result).toContainText('7.5000, 18.0000')
  await btn(page, 'Done').click()
  expect(await saved(page)).toBe(before)
})

test('a guide corner reports undefined curvature and another station reports an infinite radius', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Corner',
    features: [feature({ name: 'Route', datum: 39, rail: [p(0, 0), p(10, 0), p(10, 10)] })],
  })
  const result = await inspect(page, 'Route')
  await expect(result).toContainText('undefined')
  await expect(page.getByLabel('V parameter')).toHaveCount(0)
  await page.getByLabel('U parameter').fill('0.1')
  await page.getByRole('dialog').getByRole('button', { name: 'Measure' }).click()
  await expect(result).toContainText('Signed curvature')
  await expect(result).toContainText('∞')
  await expect(result).toContainText('2.0000, 0.0000, 0.0000')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('an out-of-trim sample has an explicit diagnostic and no stale numbers', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Cut panel',
    features: [
      guide,
      feature({ name: 'Stock', datum: 27, profiles: [1], dir_y: 1, dir_z: 0 }),
      feature({ name: 'Stop', datum: 1, support: 2, z: 10 }),
      feature({ name: 'Trimmed', datum: 34, profiles: [2], reference: 3 }),
    ],
  })
  const result = await inspect(page, 'Trimmed')
  await expect(result).toContainText('Principal')
  await page.getByLabel('U parameter').fill('0.1')
  await page.getByRole('dialog').getByRole('button', { name: 'Measure' }).click()
  await expect(result).toContainText('Outside the retained surface')
  await expect(result).not.toContainText('Principal')
})
