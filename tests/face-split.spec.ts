import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { extrusion } from './fixtures.ts'
import { feature } from '../src/project.ts'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('spinbutton', { name, exact: true })

async function split(page: Page) {
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Split face')
  await button(page, 'Split face').click()
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

async function pick(page: Page) {
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  const r = (await page.locator('#work').boundingBox())!
  await page.mouse.click(r.x + r.width / 2 + 55, r.y + r.height / 2 + 15)
}

test('split face is searchable, cancels, reopens after reload and supports one-sided Press Pull', async ({
  page,
}) => {
  await openProject(page, extrusion())
  await split(page)
  await expect(page.locator('#toast')).toContainText('planar faces')
  await pick(page)
  await split(page)
  await field(page, 'Plane offset').fill('50')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('#tree .row')).toHaveCount(2)
  await pick(page)
  await split(page)
  await field(page, 'Plane offset').fill('2')
  await button(page, 'Accept').click()
  await page.reload()
  await page.locator('#tree .row').last().dblclick()
  await expect(field(page, 'Plane offset')).toHaveValue('2.00')
  await page.keyboard.press('Escape')
  await pick(page)
  await page.keyboard.press('q')
  await expect(page.locator('#properties')).toContainText('Split face 1 · Region 1')
  await field(page, 'Distance').fill('5')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('170.16 cm³')
})

test('projected sketch can be selected and changed on a face split', async ({ page }) => {
  const doc = extrusion()
  doc.features.push(feature({ name: 'Insert outline', sketch: true, width: 20, length: 10, x: -25 }))
  await openProject(page, doc)
  await pick(page)
  await split(page)
  const tool = page.locator('[data-key=split_tool]')
  await tool.selectOption({ label: 'Insert outline' })
  await button(page, 'Accept').click()
  await page.reload()
  await page.locator('#tree .row').last().dblclick()
  await expect(tool).toHaveValue('3.0')
  await tool.selectOption({ label: 'Plane by normal' })
  await field(page, 'Plane offset').fill('-5')
  await button(page, 'Accept').click()
  await expect(page.locator('#tree .row')).toHaveCount(4)
})
