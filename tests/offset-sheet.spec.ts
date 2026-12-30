import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { empty, feature } from '../src/project.ts'

test('a reverse and offset use the chosen sheet, reject folds, reopen and export', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const offset = page.getByRole('spinbutton', { name: 'Offset', exact: true })
  async function choose(name: string) {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Canopy',
    features: [
      feature({
        name: 'Arch',
        datum: 23,
        rail: [
          { x: 10, y: 0, z: 15 },
          { x: 20, y: 0, z: 15 },
          { x: 30, y: 0, z: 0 },
        ],
      }),
      feature({ name: 'Panel', datum: 27, profiles: [1], dir_y: 1, dir_z: 0, depth: 18 }),
    ],
  })
  await button('Panel').click()
  await choose('Reverse normals')
  await expect(page.getByLabel('Source sheet')).toHaveValue('2')
  await button('Accept').click()
  await button('Reverse normals 1').click()
  await expect(page.locator('.datum.construction[data-index="1"]')).toHaveCount(0)
  await choose('Offset surface')
  await expect(offset).toHaveValue('5.00')
  await expect(page.getByLabel('Source sheet')).toHaveValue('3')
  await expect(page.locator('#properties')).toContainText('approximate')
  await offset.fill('10')
  await expect(button('Accept')).toBeDisabled()
  await page.getByLabel('Source sheet').selectOption('2')
  await expect(button('Accept')).toBeEnabled()
  await offset.fill('3')
  await page.getByLabel('Source sheet').selectOption('3')
  await button('Accept').click()
  await page.reload()
  await button('Offset surface 1').dblclick()
  await expect(offset).toHaveValue('3.00')
  await expect(page.getByLabel('Source sheet')).toHaveValue('3')
  await offset.fill('-2')
  await button('Accept').click()
  await button('Offset surface 1').click()
  const download = page.waitForEvent('download')
  await choose('Export surface STEP')
  const file = await download
  const text = await readFile(await file.path(), 'utf8')
  expect(text).toContain('B_SPLINE_SURFACE_WITH_KNOTS')
  expect(text.match(/=OPEN_SHELL\(/g)).toHaveLength(1)
  const rows = await page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
  expect(rows[2]).toMatchObject({ datum: 38, profiles: [2] })
  expect(rows[3]).toMatchObject({ datum: 37, profiles: [3], z: -2 })
})
