import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('every Insert primitive commits its own shape and can be undone', async ({ page }) => {
  await tab(page, 'Insert').click()
  const shapes = [
    ['Block', 0],
    ['Cylinder', 1],
    ['Cone', 6],
    ['Sphere', 7],
    ['Tube', 8],
    ['Slot', 2],
    ['Polygon prism', 3],
    ['Elliptical prism', 5],
  ] as const
  for (const [name, shape] of shapes) {
    await test.step(name, async () => {
      await button(page, name).click()
      await button(page, 'Accept').click()
      await expect(page.locator('#parts .count')).toHaveText('1')
      expect(await saved(page)).toMatchObject([{ shape, sketch: false }])
      await page.locator('header [data-act=undo]').click()
      await expect(page.locator('#parts .count')).toHaveText('0')
    })
  }
})

test('Shell opens the selected side of a newly inserted block', async ({ page }) => {
  await tab(page, 'Insert').click()
  await button(page, 'Block').click()
  await button(page, 'Accept').click()
  await tab(page, 'Model').click()
  await page.locator('#cube [data-view=Right]').click()
  await expect(page.locator('#view-name')).toHaveText('Right')
  const work = (await page.locator('#work').boundingBox())!
  await page.mouse.click(work.x + work.width / 2 + 30, work.y + work.height / 2 + 20)
  await expect(page.locator('#message')).toContainText('Side face')
  await button(page, 'Shell').click()
  await expect(page.getByRole('combobox', { name: 'Opening' })).toHaveValue('3')
  await button(page, 'Accept').click()
  expect((await saved(page))[1]).toMatchObject({ shell_kind: 2, open_face: 3 })
  // A 30 × 20 × 8 block with a 1 mm wall loses a 29 × 18 × 6 cavity.
  await expect(page.locator('#details')).toContainText('1.67 cm³')
})

test('Pattern targets a just-accepted extrusion without a second selection', async ({ page }) => {
  await button(page, 'Sketch').click()
  await button(page, 'Rectangle').click()
  await page.mouse.click(660, 350)
  await page.mouse.click(924, 477)
  await button(page, 'Accept').click()
  await button(page, 'Extrude').click()
  await button(page, 'Accept').click()
  await button(page, 'Pattern').click()
  await page.locator('#properties').getByRole('button', { name: 'Grid', exact: true }).click()
  await page.getByRole('spinbutton', { name: 'X spacing' }).fill('150')
  await button(page, 'Accept').click()
  expect((await saved(page))[1]).toMatchObject({ profile: 1, nx: 2, dx: 150 })
})
