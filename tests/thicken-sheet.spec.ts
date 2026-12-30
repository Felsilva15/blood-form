import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))

async function preview(page: Page) {
  await button(page, 'Sheet').click()
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Thicken surface')
  await button(page, 'Thicken surface').click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('the first planar surface makes a signed solid and keeps editable thickness across reload', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Surface blank',
    features: [
      feature({ name: 'Outline', sketch: true, width: 20, length: 12 }),
      feature({ name: 'Sheet', datum: 21, reference: 1, z: 5, offset_x: 2 }),
    ],
  })
  await preview(page)
  await expect(page.getByLabel('Planar surface', { exact: true })).toHaveValue('2')
  await expect(page.locator('#properties')).not.toContainText('Intersect')
  const thickness = page.getByLabel('Thickness', { exact: true })
  await thickness.fill('0')
  await expect(button(page, 'Accept')).toBeDisabled()
  await thickness.fill('-4')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[2]).toMatchObject({ shell_kind: 15, reference: 2, thickness: -4 })
  await expect(page.locator('#details')).toContainText('1.54 cm³')
  await page.reload()
  await button(page, 'Thicken surface 1').dblclick()
  expect(Number(await thickness.inputValue())).toBe(-4)
  await thickness.fill('3')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('1.15 cm³')
})

test('a sheet on an existing body can join or cut without changing the supporting face', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Surface pocket',
    features: [
      feature({ name: 'Block', width: 40, length: 30, depth: 8 }),
      feature({ name: 'Outline', sketch: true, reference: 1, face: 1, width: 20, length: 12 }),
      feature({ name: 'Sheet', datum: 21, reference: 2 }),
    ],
  })
  await preview(page)
  await expect(page.locator('#details')).toContainText('9.84 cm³')
  await button(page, 'Cut').click()
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('Thickness', { exact: true }).fill('-3')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[3]).toMatchObject({
    shell_kind: 15,
    reference: 3,
    thickness: -3,
    cut: true,
  })
  await expect(page.locator('#details')).toContainText('8.88 cm³')
})

test('changing the normal thickness retains the curved sheet and survives a project reload', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Drive guard',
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
      feature({ name: 'Sheet', datum: 27, profiles: [1], dir_y: 1, dir_z: 0, depth: 18 }),
    ],
  })
  await preview(page)
  await expect(page.getByLabel('Source surface', { exact: true })).toHaveValue('2')
  const size = page.getByLabel('Thickness', { exact: true })
  await size.fill('-11')
  await expect(button(page, 'Accept')).toBeDisabled()
  await size.fill('1.5')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('1.09 cm³')
  await page.reload()
  await button(page, 'Thicken surface 1').dblclick()
  expect(Number(await size.inputValue())).toBe(1.5)
  await size.fill('-1.5')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[2]).toMatchObject({ reference: 2, shell_kind: 15, thickness: -1.5 })
  await page.keyboard.press('Control+z')
  expect((await saved(page)).features[2].thickness).toBe(1.5)
})
