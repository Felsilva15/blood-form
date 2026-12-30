import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readProject } from '../src/project.ts'

const selig = 'Vane\n1 0\n0.5 0.12\n0 0\n0.5 -0.08\n1 0'
const led = 'Test wing\n3 3\n0 0\n0.5 0.12\n1 0\n0 0\n0.5 -0.08\n1 0'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Insert airfoil')
  await button(page, 'Insert airfoil').click()
})
test('the file picker reads a Lednicer file into a selected, editable profile ready for Extrude', async ({
  page,
}) => {
  const panel = page.getByRole('dialog')
  await panel
    .getByLabel('Airfoil file')
    .setInputFiles({ name: 'vane.dat', mimeType: 'text/plain', buffer: Buffer.from(led) })
  await expect(panel.getByLabel('Coordinates')).toHaveValue(led)
  await panel.getByLabel('Sketch name').fill('Rotor vane')
  await panel.getByLabel('Chord', { exact: true }).fill('80')
  await panel.getByLabel('Sketch plane').selectOption('-2')
  await panel.getByLabel('Pivot fraction').fill('0.25')
  await panel.getByLabel('Pivot Y').fill('1.5')
  await panel.getByLabel('Orientation').selectOption('1')
  await panel.getByRole('button', { name: 'Insert', exact: true }).click()
  await expect(panel).toBeHidden()
  const row = (await stored(page)).features[0]
  expect(row).toMatchObject({ name: 'Rotor vane', width: 80, x: 20, support: 1, sketch: true })
  expect(row.y).toBeCloseTo(-0.1)
  await button(page, 'Extrude').click()
  await expect(page.locator('#properties')).toBeVisible()
  await button(page, 'Accept').click()
  expect((await stored(page)).features[1].profile).toBe(1)
  await page.reload()
  await expect(button(page, 'Rotor vane')).toBeVisible()
  await expect(page.locator('#parts .count')).toHaveText('1')
})
test('an invalid paste stays open for correction, accepts a Selig file and undoes in one step', async ({
  page,
}) => {
  const panel = page.getByRole('dialog')
  await panel.getByLabel('Coordinates').fill('1 0\n0 1')
  await panel.getByRole('button', { name: 'Insert', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('closed airfoil')
  await expect(page.locator('#tree [data-act=feature]')).toHaveCount(0)
  await panel.getByLabel('Coordinates').fill(selig)
  await panel.getByRole('button', { name: 'Insert', exact: true }).click()
  await expect(panel).toBeHidden()
  await expect(page.locator('#tree [data-act=feature]')).toHaveCount(1)
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('#tree [data-act=feature]')).toHaveCount(0)
})
