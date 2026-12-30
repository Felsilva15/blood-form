import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { extrusion } from './fixtures.ts'
import { pickPoint } from './fixture-picks.ts'

test('Delete face heals a picked chamfer, preserves its history and blocks an open box', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  async function search() {
    await button('Search commands').click()
    await page.getByPlaceholder('Search tools…').fill('Delete face')
    await button('Delete face').click()
  }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
  await page.mouse.click(...(await pickPoint(page, 'top3')))
  await button('Chamfer').click()
  await page.getByRole('spinbutton', { name: 'Distance', exact: true }).fill('5')
  await button('Accept').click()
  await expect(page.locator('#details')).toContainText('161.56 cm³')
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  const work = await page.locator('#work').boundingBox()
  const x = work!.x + work!.width / 2,
    y = work!.y + work!.height / 2
  await page.mouse.click(x, y - 7 + (0.72 * work!.width * 17.5) / 80)
  await expect(page.locator('#message')).toContainText('Bevel face')
  await search()
  await expect(page.locator('#properties')).toContainText('Extend neighboring planes')
  await expect(page.locator('#details')).toContainText('162.56 cm³')
  await button('Accept').click()
  await page.reload()
  await page.locator('#tree .row').last().dblclick()
  await expect(page.locator('#properties')).toContainText('Chamfer 1 · Bevel face 1')
  await page.keyboard.press('Escape')
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  await page.mouse.click(x + 24, y + 25)
  await expect(page.locator('#message')).toContainText('Top face')
  await search()
  await expect(button('Accept')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('#tree .row')).toHaveCount(4)
  await expect(page.locator('#details')).toContainText('162.56 cm³')
})
