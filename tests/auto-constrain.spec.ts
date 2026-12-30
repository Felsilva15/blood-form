import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('suggestions preview a selected sketch, respect cancellation, persist as editable constraints and undo', async ({
  page,
}) => {
  const sketch = feature({
    name: 'Contour',
    sketch: true,
    shape: 4,
    width: 40,
    length: 20,
    path: [
      { x: 0, y: 0 },
      { x: 39.9, y: 0.1 },
      { x: 40, y: 20 },
      { x: 0.1, y: 19.9 },
    ],
  })
  await openProject(page, {
    ...empty(),
    name: 'Alignment',
    features: [sketch, feature({ profile: 1, depth: 6 })],
  })
  await button(page, 'Contour').click()
  await choose(page, 'Auto constrain')
  const dialog = page.getByRole('dialog')
  const suggestions = dialog.getByRole('list', { name: 'Suggested constraints' })
  await expect(suggestions.locator('li')).toHaveCount(4)
  await expect(dialog).toContainText('0.0707 mm')
  await dialog.getByLabel('Detect constraints').selectOption('1')
  await dialog.getByLabel('Maximum movement').fill('0.01')
  await expect(dialog).toContainText('No new independent')
  await expect(dialog.getByRole('button', { name: 'Apply' })).toBeDisabled()
  await dialog.getByLabel('Maximum movement').fill('0.5')
  await dialog.getByLabel('Angle tolerance').fill('11')
  await expect(dialog.getByRole('button', { name: 'Apply' })).toBeDisabled()
  await dialog.getByLabel('Angle tolerance').fill('2')
  await expect(suggestions.locator('li')).toHaveCount(4)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  expect((await saved(page))[0].constraints).toBeUndefined()
  await choose(page, 'Auto constrain')
  await dialog.getByRole('button', { name: 'Apply' }).click()
  const list = page.getByRole('list', { name: 'Sketch constraints' })
  await expect(list.locator('li')).toHaveCount(4)
  await expect(list).toContainText('Vertical 4–1')
  await expect(page.locator('#details')).toContainText('4.76 cm³')
  await choose(page, 'Auto constrain')
  await expect(dialog).toContainText('No new independent')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await button(page, 'Accept').click()
  expect((await saved(page))[0].constraints).toHaveLength(4)
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page))[0].constraints).toBeUndefined()
  await page.locator('header [data-act=redo]').click()
  await page.reload()
  await button(page, 'Contour').dblclick()
  await button(page, 'Remove constraint 4').click()
  await expect(list.locator('li')).toHaveCount(3)
  await choose(page, 'Finish with auto constraints')
  await expect(suggestions.locator('li')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Finish sketch' }).click()
  expect((await saved(page))[0].constraints).toHaveLength(4)
})

test('finish with auto constraints commits a newly drawn polyline in one undoable step', async ({ page }) => {
  await button(page, 'Sketch').click()
  await button(page, 'Polyline').click()
  for (const [x, y] of [
    [500, 350],
    [800, 350],
    [800, 420],
    [620, 420],
    [620, 530],
    [500, 530],
  ])
    await page.mouse.click(x, y)
  await page.keyboard.press('Enter')
  await choose(page, 'Finish with auto constraints')
  await page.getByLabel('Detect constraints').selectOption('1')
  await expect(page.getByRole('list', { name: 'Suggested constraints' }).locator('li')).toHaveCount(6)
  await button(page, 'Finish sketch').click()
  expect((await saved(page))[0].constraints).toHaveLength(6)
  await page.locator('header [data-act=undo]').click()
  expect(await saved(page)).toHaveLength(0)
  await page.locator('header [data-act=redo]').click()
  await button(page, 'Sketch 1').click()
  await button(page, 'Extrude').click()
  await button(page, 'Accept').click()
  expect(await saved(page)).toMatchObject([{ sketch: true, shape: 4 }, { profile: 1 }])
})
