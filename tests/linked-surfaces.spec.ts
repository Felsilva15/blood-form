import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 3000 })
}
const anchor = (x: number, y: number, z = 0) => feature({ name: 'Anchor ' + x + ' ' + y, datum: 3, x, y, z })
const guide = (name: string, reference: number, alongY = false) =>
  feature({
    name,
    datum: 23,
    reference,
    rail: [1, 2, 3].map((i) => ({ x: alongY ? 0 : i * 10, y: alongY ? i * 10 : 0, z: 0 })),
  })
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
const stations = [anchor(10, 0), guide('Base curve', 1), anchor(10, 30), guide('Back curve', 3)]
for (const example of [
  { name: 'Surface extrude', k: 27, rows: stations.slice(0, 2) },
  { name: 'Ruled surface', k: 28, rows: stations },
  { name: 'Surface sweep', k: 29, rows: [...stations.slice(0, 2), guide('Rail path', 1, true)] },
  {
    name: 'Surface revolve',
    k: 30,
    rows: [...stations.slice(0, 2), feature({ name: 'Spin axis', datum: 4 })],
  },
  {
    name: 'Fill surface',
    k: 31,
    rows: [...stations, guide('Left curve', 1, true), anchor(40, 0), guide('Right curve', 6, true)],
  },
  {
    name: 'Curve mesh',
    k: 33,
    rows: [
      ...stations.slice(0, 2),
      anchor(10, 15),
      guide('Middle', 3),
      anchor(10, 30),
      guide('Last', 5),
      guide('Left', 1, true),
      anchor(25, 0),
      guide('Center', 8, true),
      anchor(40, 0),
      guide('Right', 10, true),
    ],
  },
  {
    name: 'Surface loft',
    k: 32,
    rows: [...stations.slice(0, 2), anchor(10, 15, 8), guide('Middle', 3), anchor(10, 30), guide('Last', 5)],
  },
])
  test(
    example.name + ' previews a linked surface, reloads and exports a single STEP face',
    async ({ page }) => {
      await openProject(page, { ...empty(), name: 'Patch', features: example.rows })
      await choose(page, example.name)
      if (example.k === 27) {
        await expect(button(page, 'Accept')).toBeDisabled()
        await page.getByLabel('Direction Z').fill('2')
        await button(page, 'Reverse').click()
      }
      if (example.k === 28) {
        await page.getByLabel('Curve 2').selectOption('2')
        await expect(button(page, 'Accept')).toBeDisabled()
        await page.getByLabel('Curve 2').selectOption('4')
      }
      await expect(button(page, 'Accept')).toBeEnabled()
      await button(page, 'Accept').click()
      const doc = await saved(page)
      expect(doc.features.at(-1)?.datum).toBe(example.k)
      if (example.k === 27) expect(doc.features.at(-1)?.reverse).toBe(true)
      await page.reload()
      await expect(page.locator('#tree .row')).toHaveCount(example.rows.length + 1)
      await button(page, example.name + ' 1').click()
      await expect(
        page
          .locator('.datum.construction')
          .filter({ hasText: example.name + ' 1' })
          .locator('path'),
      ).toHaveCount(1)
      const grab = page.waitForEvent('download')
      await choose(page, 'Export surface STEP')
      const text = await readFile(await (await grab).path(), 'utf8')
      expect(text.match(/=OPEN_SHELL\(/g)).toHaveLength(1)
      expect(text.match(/=ADVANCED_FACE\(/g)).toHaveLength(1)
      expect(text).toContain('B_SPLINE_SURFACE')
      await button(page, example.name + ' 1').dblclick()
      await expect(button(page, 'Accept')).toBeEnabled()
    },
  )

test('Trim sheet edits the retained side, restores the sheet after a bad plane and reopens', async ({
  page,
}) => {
  const source = feature({ name: 'Panel', datum: 27, profiles: [2], depth: 20 })
  const plane = feature({ name: 'Fence', datum: 1, support: 2, z: 18 })
  await openProject(page, { ...empty(), name: 'Trim', features: [...stations.slice(0, 2), source, plane] })
  await button(page, 'Panel').click()
  await choose(page, 'Trim sheet')
  await expect(button(page, 'Accept')).toBeEnabled()
  await page.getByLabel('Cutting plane').selectOption('0')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('Cutting plane').selectOption('4')
  await button(page, 'Reverse').click()
  await button(page, 'Accept').click()
  await page.reload()
  await button(page, 'Trim sheet 1').click()
  await expect(page.locator('.datum.construction[data-index="2"]')).toHaveCount(0)
  await button(page, 'Panel').click()
  await expect(page.locator('.datum.construction[data-index="2"]')).toHaveCount(1)
  await button(page, 'Trim sheet 1').click()
  expect((await saved(page)).features.at(-1)).toMatchObject({
    datum: 34,
    profiles: [3],
    reference: 4,
    reverse: true,
  })
  const pending = page.waitForEvent('download')
  await choose(page, 'Export surface STEP')
  expect(await readFile(await (await pending).path(), 'utf8')).toContain('=OPEN_SHELL(')
})
