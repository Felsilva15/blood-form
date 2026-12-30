import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { extrusion } from './fixtures.ts'
import { pickPoint } from './fixture-picks'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('spinbutton', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
})

for (const name of ['Press Pull', 'Transform face']) {
  test(
    name + ' leaves the previous solid intact on cancellation and reopens with signed offsets',
    async ({ page }) => {
      const choose = async () => {
        await button(page, 'Search commands').click()
        await page.getByPlaceholder('Search tools…').fill(name)
        await button(page, name).click()
      }
      await choose()
      await expect(page.locator('#toast')).toContainText('one planar face')
      await page.locator('#cube [data-view=Top]').click()
      await expect(page.locator('#view-name')).toHaveText('Top')
      const r = (await page.locator('#work').boundingBox())!
      const pick = () => page.mouse.click(r.x + r.width / 2 + 35, r.y + r.height / 2 + 15)
      await pick()
      await choose()
      await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
      await page.keyboard.press('Escape')
      await expect(page.locator('#tree .row')).toHaveCount(2)
      await pick()
      const press = name === 'Press Pull'
      if (press) await page.keyboard.press('q')
      else await choose()
      const offset = field(page, press ? 'Distance' : 'Move Z')
      await offset.fill('-52')
      await expect(button(page, 'Accept')).toBeDisabled()
      await offset.fill('-5.8')
      if (!press) await field(page, 'Move X').fill('6')
      await button(page, 'Accept').click()
      await expect(page.locator('#details')).toContainText('144 cm³')
      await page.reload()
      await page.locator('#tree .row').last().dblclick()
      expect(Number(await offset.inputValue())).toBe(-5.8)
      if (!press) expect(Number(await field(page, 'Move X').inputValue())).toBe(6)
      await page.keyboard.press('Escape')
      await expect(page.locator('#tree .row').last()).toContainText(name + ' 1')
    },
  )
}

test('Q on two edges edits one fillet, never a face offset', async ({ page }) => {
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await page.keyboard.down('Control')
  await page.mouse.click(...(await pickPoint(page, 'vertical1')))
  await page.keyboard.up('Control')
  await expect(page.locator('.chosen-edge')).toHaveCount(2)
  await page.keyboard.press('q')
  await expect(page.locator('.finish-edges li')).toHaveCount(2)
  await field(page, 'Radius').fill('6')
  await button(page, 'Accept').click()
  await expect(page.locator('#tree .row').last()).toContainText('Fillet 1')
})
