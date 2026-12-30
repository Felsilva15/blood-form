import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { type Project } from '../src/project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 3000 })
}
async function exportOffset(page: Page) {
  await button(page, 'Offset curve 1').click()
  const download = page.waitForEvent('download')
  await choose(page, 'Export curve DXF')
  return readFile(await (await download).path(), 'utf8')
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('an offset remains linked after reopening, flipping side and editing the source', async ({ page }) => {
  await choose(page, 'Open arc')
  await button(page, 'Accept').click()
  await button(page, 'Open arc 1').click()
  await choose(page, 'Offset curve')
  await expect(page.getByLabel('Guide curve')).toHaveValue('1')
  const distance = page.getByLabel('Distance', { exact: true })
  await distance.fill('0')
  await expect(button(page, 'Accept')).toBeDisabled()
  await distance.fill('3')
  await button(page, 'Flip side').click()
  await button(page, 'Accept').click()
  await page.reload()
  expect((await saved(page)).features[1]).toMatchObject({ datum: 52, z: 3, reference: 1, reverse: true })
  expect(await exportOffset(page)).toContain('\n40\n12.0\n')
  await button(page, 'Open arc 1').dblclick()
  await button(page, 'Reverse').click()
  await button(page, 'Accept').click()
  expect(await exportOffset(page)).toContain('\n40\n18.0\n')
  await button(page, 'Offset curve 1').dblclick()
  await distance.fill('4')
  await button(page, 'Accept').click()
  expect(await exportOffset(page)).toContain('\n40\n19.0\n')
  await choose(page, 'Plane along path')
  await expect(page.getByLabel('Guide curve')).toHaveValue('2')
  await button(page, 'Accept').click()
  await page.reload()
  expect((await saved(page)).features[2]).toMatchObject({ datum: 36, reference: 2 })
})

test('an offset can be relinked from a line to a fitted open spline and reused for a sheet', async ({
  page,
}) => {
  for (const name of ['Open line', 'Open spline']) {
    await choose(page, name)
    await button(page, 'Accept').click()
  }
  await button(page, 'Open line 1').click()
  await choose(page, 'Offset curve')
  await expect(page.getByLabel('Guide curve')).toHaveValue('1')
  await page.getByLabel('Guide curve').selectOption('2')
  await expect(page.getByText(/maximum deviation of 0.05 mm/)).toBeVisible()
  await page.getByLabel('Distance', { exact: true }).fill('-8')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('Distance', { exact: true }).fill('3')
  await button(page, 'Accept').click()
  await page.reload()
  expect(await exportOffset(page)).toContain('AcDb3dPolyline')
  await choose(page, 'Surface extrude')
  await page.getByLabel('Direction X').fill('0')
  await page.getByLabel('Direction Z').fill('1')
  await expect(button(page, 'Accept')).toBeEnabled()
  await button(page, 'Accept').click()
  expect((await saved(page)).features[3]).toMatchObject({ datum: 27, profiles: [3] })
})
