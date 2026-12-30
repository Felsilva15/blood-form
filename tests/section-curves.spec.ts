import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const history = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
async function search(page: Page) {
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('section DXF')
  return button(page, 'Export section DXF')
}
async function drawing(page: Page) {
  const choice = await search(page)
  const saved = page.waitForEvent('download')
  await choice.click()
  const file = await saved
  expect(file.suggestedFilename()).toMatch(/section\.dxf$/)
  return readFile(await file.path(), 'utf8')
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Valve plate',
    features: [
      feature({ name: 'Base plate', width: 40, length: 24, depth: 8 }),
      feature({ name: 'Mid height', datum: 1, z: 4 }),
      feature({ name: 'Ports', width: 6, length: 4, nx: 2, dx: 16, through: true, cut: true }),
    ],
  })
})
test('a selected datum exports the final cut, preserves history and reports an exterior plane', async ({
  page,
}) => {
  await button(page, 'Base plate').click()
  await expect(await search(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await button(page, 'Mid height').click()
  const before = await history(page)
  const text = await drawing(page)
  expect(text.match(/LWPOLYLINE/g)).toHaveLength(3)
  expect(text.match(/8\nHOLE\n/g)).toHaveLength(2)
  expect(await history(page)).toEqual(before)
  await button(page, 'Mid height').dblclick()
  await page.locator('#properties [data-key=z]').fill('12')
  await button(page, 'Accept').click()
  await button(page, 'Mid height').click()
  await (await search(page)).click()
  await expect(page.locator('#toast')).toContainText('cross the interior')
  await expect(page.locator('#tree .row')).toHaveCount(3)
})
test('Section search exports both sides of a custom plane with the same contours and leaves preview active', async ({
  page,
}) => {
  const before = await history(page)
  await button(page, 'Section').click()
  await button(page, 'Z').click()
  const text = await drawing(page)
  expect(text.match(/LWPOLYLINE/g)).toHaveLength(3)
  await button(page, 'Custom').click()
  await field(page, 'Normal X').fill('1')
  await field(page, 'Normal Y').fill('1')
  await field(page, 'Normal Z').fill('0')
  const diagonal = await drawing(page)
  expect(diagonal).toContain('LWPOLYLINE')
  await button(page, 'Positive').click()
  expect(await drawing(page)).toBe(diagonal)
  await field(page, 'Normal X').fill('0')
  await field(page, 'Normal Y').fill('0')
  await expect(page.locator('#error')).toContainText('nonzero normal')
  await expect(await search(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('#properties')).toBeHidden()
  expect(await history(page)).toEqual(before)
})

async function runCommand(page: Page, name: string) {
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill(name)
  await button(page, name).click()
}
test('a linked body trim reopens, switches sides and responds to its datum', async ({ page }) => {
  await button(page, 'Mid height').click()
  await runCommand(page, 'Trim body')
  const side = page.getByRole('combobox', { name: 'Keep side' })
  await expect(side).toHaveValue('1')
  await side.selectOption('2')
  await button(page, 'Accept').click()
  expect((await history(page))[3]).toMatchObject({ reference: 2, shell_kind: 23, open_face: 2 })
  await page.reload()
  await button(page, 'Trim body 1').dblclick()
  await expect(side).toHaveValue('2')
  await side.selectOption('1')
  await button(page, 'Accept').click()
  await button(page, 'Mid height').dblclick()
  await page.locator('#properties [data-key=z]').fill('12')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.locator('#properties [data-key=z]').fill('2')
  await button(page, 'Accept').click()
  expect((await history(page))[1].z).toBe(2)
  await page.locator('header [data-act=undo]').click()
  expect((await history(page))[1].z).toBe(4)
})
test('split into editable parts leaves the source and both part histories independent', async ({ page }) => {
  const original = await history(page)
  await button(page, 'Mid height').click()
  await runCommand(page, 'Split body into parts')
  await expect(page.locator('#doc-name')).toHaveText('Positive half 1')
  expect((await history(page))[3]).toMatchObject({ open_face: 2 })
  await button(page, 'Mid height').dblclick()
  await page.locator('#properties [data-key=z]').fill('2')
  await button(page, 'Accept').click()
  const tab = (name: string) => page.locator('#project-tabs [role=tab]').filter({ hasText: name }).click()
  await tab('Negative half 1')
  const sibling = await history(page)
  expect(sibling[3]).toMatchObject({ open_face: 1 })
  expect(sibling.slice(0, 3)).toEqual(original)
  await tab('Valve plate')
  expect(await history(page)).toEqual(original)
  await tab('Positive half 1')
  expect((await history(page))[1].z).toBe(2)
})

test('section properties include holes and preserve a live preview', async ({ page }) => {
  const before = await history(page)
  await button(page, 'Mid height').click()
  await runCommand(page, 'Section properties')
  const info = page.locator('dialog[open]')
  await expect(info).toContainText('912.0000 mm²')
  await expect(info).toContainText('168.0000 mm')
  await expect(info).toContainText('Z 4.0000')
  await expect(info).toContainText(/46.?016\.0000 mm⁴/)
  await button(page, 'Done').click()
  await button(page, 'Section').click()
  await button(page, 'Z').click()
  await runCommand(page, 'Section properties')
  await expect(info).toContainText(/170.?800\.0000 mm⁴/)
  await button(page, 'Done').click()
  await expect(page.locator('#properties')).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await history(page)).toEqual(before)
})
