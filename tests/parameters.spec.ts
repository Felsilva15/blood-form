import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))

async function parameters(page: Page) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Parameters')
  await button(page, 'Parameters').click()
  await expect(page.getByRole('dialog')).toContainText('Parameters')
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})

test('parameters stage together, lock driven dimensions, regenerate, undo, persist and unlink', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Parametric bracket',
    features: [feature({ name: 'Outline', sketch: true }), feature({ name: 'Raise', profile: 1 })],
  })
  await expect(page.locator('#tools')).not.toContainText('Parameters')
  const input = page.getByRole('textbox', { name: 'Expressions' })
  const pick = page.getByRole('combobox', { name: 'Feature' })
  const apply = button(page, 'Apply')
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await parameters(page)
  await input.fill('let span = 40\nwidth = span\nlength = span / 2')
  await expect(page.locator('#parameter-feedback')).toContainText('40.0000 mm')
  await pick.selectOption('1')
  await input.fill('depth = span / 0')
  await apply.click()
  await expect(page.locator('#parameter-feedback')).toContainText('Raise')
  expect((await saved(page)).features[0].parameters).toBeUndefined()
  await input.fill('depth = span / 10')
  await apply.click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page.locator('#details')).toContainText('3.2 cm³')
  expect((await saved(page)).features[0].width).toBe(40)
  expect((await saved(page)).features[1].depth).toBe(4)
  await button(page, 'Raise').dblclick()
  await expect(field('Depth')).toHaveAttribute('readonly', '')
  await expect(field('Depth')).toHaveValue('4.00')
  await page.keyboard.press('Escape')
  await button(page, 'Outline').dblclick()
  await expect(field('Width')).toHaveAttribute('readonly', '')
  await expect(field('Length')).toHaveAttribute('readonly', '')
  await field('Corner radius').fill('2')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[0].radius).toBe(2)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Parametric bracket')
  await parameters(page)
  await pick.selectOption('0')
  await expect(input).toHaveValue('let span = 40\nwidth = span\nlength = span / 2')
  await input.fill('let span = 80\nwidth = span\nlength = span / 2')
  await apply.click()
  expect((await saved(page)).features[1].depth).toBe(8)
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page)).features[1].depth).toBe(4)
  await parameters(page)
  await pick.selectOption('1')
  await input.fill('')
  await apply.click()
  await button(page, 'Raise').dblclick()
  await expect(field('Depth')).toBeEditable()
  await expect(field('Depth')).toHaveValue('4.00')
  await page.keyboard.press('Escape')
})

test('invalid expressions, bad dimensions and cancellation preserve the current document', async ({
  page,
}) => {
  await parameters(page)
  await expect(page.getByRole('dialog')).toContainText('Create a feature first')
  await button(page, 'Done').click()
  await openProject(page, {
    ...empty(),
    name: 'Plate',
    features: [feature({ name: 'Plate', width: 10, parameters: 'width = 30' })],
  })
  const before = await saved(page)
  expect(before.features[0].width).toBe(30)
  await parameters(page)
  const input = page.getByLabel('Expressions')
  await input.fill('width = unbound')
  await button(page, 'Apply').click()
  await expect(page.locator('#parameter-feedback')).toContainText('Invalid parameter')
  await input.fill('width = 0')
  await button(page, 'Apply').click()
  await expect(page.locator('#parameter-feedback')).toContainText('0.01 mm')
  await input.fill('width = 50')
  await button(page, 'Cancel').click()
  expect(await saved(page)).toEqual(before)
})

test('driven grid counts and spacing stay read-only and survive regeneration', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Fixture',
    features: [
      feature({ name: 'Block', width: 60, length: 32, depth: 5 }),
      feature({ name: 'Locator', width: 6, length: 4, cut: true, through: true }),
    ],
  })
  await button(page, 'Locator').click()
  await parameters(page)
  const input = page.getByRole('textbox', { name: 'Expressions' })
  await input.fill('nx = 3.5')
  await button(page, 'Apply').click()
  await expect(page.locator('#parameter-feedback')).toContainText('Locator')
  await input.fill('let pitch = 14\nnx = 3\nny = 2\ndx = pitch\ndy = pitch - 2')
  await button(page, 'Apply').click()
  await expect(page.locator('#details')).toContainText('8.88 cm³')
  await page.reload()
  await button(page, 'Locator').click()
  await button(page, 'Pattern').click()
  for (const field of ['Columns', 'Rows', 'X spacing', 'Y spacing']) {
    await expect(page.getByRole('spinbutton', { name: field, exact: true })).toHaveAttribute('readonly', '')
  }
  await page.keyboard.press('Escape')
  expect((await saved(page)).features[1]).toMatchObject({ nx: 3, ny: 2, dx: 14, dy: 12 })
})
