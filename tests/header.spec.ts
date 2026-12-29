import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('the desktop header places tools after history and search after Agent', async ({ page }) => {
  const tools = page.locator('header #tools')
  const find = page.locator('header .agent-toggle + #find')
  await expect(page.locator('header [data-act=redo] + #command')).toBeVisible()
  await expect(tools.getByRole('button', { name: 'Sketch', exact: true })).toBeVisible()
  for (const width of [1280, 1366, 1440, 1536, 1920, 1024]) {
    await page.setViewportSize({ width, height: 850 })
    const history = (await page.locator('header [data-act=redo]').boundingBox())!
    const toolsBox = (await tools.boundingBox())!
    const search = (await find.boundingBox())!
    const agent = (await page.locator('header .agent-toggle').boundingBox())!
    expect(toolsBox.x).toBeGreaterThanOrEqual(history.x + history.width)
    expect(toolsBox.x + toolsBox.width).toBeLessThanOrEqual(agent.x)
    expect(search.x).toBeGreaterThanOrEqual(agent.x + agent.width)
    expect(search.x + search.width).toBeLessThanOrEqual(width)
    expect(Math.abs(history.y - toolsBox.y)).toBeLessThan(4)
    expect(await tools.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    if (width >= 1280) {
      expect(
        await tools
          .locator('button span')
          .evaluateAll((labels) => labels.every((label) => label.clientWidth > 1)),
      ).toBe(true)
    }
    expect((await page.locator('main').boundingBox())!.y).toBeLessThan(56)
  }
  await find.click()
  await expect(page.getByLabel('Search tools', { exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await tools.getByRole('button', { name: 'Sketch', exact: true }).click()
  await expect(tools.getByRole('button', { name: 'Rectangle', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Assembly 1', exact: true }).click()
  await expect(tools.getByRole('button', { name: 'Insert', exact: true })).toBeVisible()
})

test('compact headers keep rename, redo, tool access and search', async ({ page }) => {
  const tools = page.locator('header #tools')
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 770 })
    expect(await tools.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  }
  for (const key of ['[data-act=rename]', '[data-act=redo]', '.agent-toggle', '#find']) {
    await expect(page.locator('header ' + key)).toBeInViewport({ ratio: 1 })
  }
  await expect(page.locator('header .agent-toggle')).toHaveAccessibleName('Agent')
  await expect(page.locator('header #find')).toHaveAccessibleName('Search tools')
  const measure = tools.getByRole('button', { name: 'Measure', exact: true })
  await expect(measure).toBeInViewport({ ratio: 1 })
  await page.locator('header [data-act=rename]').click()
  await expect(page.getByRole('dialog')).toBeVisible()
})
