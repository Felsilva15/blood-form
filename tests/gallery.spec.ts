import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readProject } from '../src/project.ts'

test('standalone gallery filters real results, orbits a part and downloads its analytic STEP offline', async ({
  page,
}, info) => {
  // The first test runs the entire 466-case gallery twice.
  if (process.env.CI) test.setTimeout(90_000)
  await page.context().setOffline(true)
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto(pathToFileURL(resolve('dist/KernelGallery.html')).href)
  await expect(page.locator('.tile')).toHaveCount(466, { timeout: 20000 })
  await expect(page.locator('.summary .fail')).toHaveText('0 failed')
  await page.screenshot({ path: info.outputPath('gallery.png') })
  await page.getByRole('button', { name: 'Booleans', exact: true }).click()
  await expect(page.locator('.tile')).toHaveCount(30)
  await page.getByLabel('Find cases').fill('counterbored')
  await expect(page.locator('.tile')).toHaveCount(1)
  await page.locator('.tile').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Analytic')
  const view = dialog.locator('canvas')
  const first = await view.screenshot()
  await view.press('ArrowLeft')
  expect((await view.screenshot()).equals(first)).toBe(false)
  const pending = page.waitForEvent('download')
  await dialog.getByText('Save STEP').click()
  const file = await pending
  expect(await readFile(await file.path(), 'utf8')).toContain('CYLINDRICAL_SURFACE')
  const projectSaved = page.waitForEvent('download')
  await dialog.getByText('Save project').click()
  const saved = await projectSaved
  expect(saved.suggestedFilename()).toBe('Counterbored hub.bloodform')
  expect(readProject(await readFile(await saved.path(), 'utf8')).features).toHaveLength(4)
  await page.keyboard.press('Escape')
  await page.getByLabel('Find cases').clear()
  await page.getByRole('button', { name: 'All cases' }).click()
  await page.getByLabel('Outcome').selectOption('refused')
  await expect(page.locator('.tile')).toHaveCount(36)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: info.outputPath('mobile.png') })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByLabel('Outcome').selectOption('fail')
  await expect(page.locator('#results')).toContainText('No cases')
  await page.getByRole('button', { name: 'Run again' }).click()
  await expect(page.locator('.summary .fail')).toHaveText('0 failed', { timeout: 20000 })
  expect(errors).toEqual([])
})

test('gallery distinguishes solid exports, open STEP faces and inspection-only surfaces', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/KernelGallery.html')).href)
  const output = page.getByLabel('Result type')
  await expect(output).toBeVisible({ timeout: 20000 })
  const find = page.getByLabel('Find cases')
  await find.fill('Three-way corner')
  await output.selectOption('faceted')
  await expect(page.locator('.tile')).toHaveCount(0)
  await output.selectOption('analytic')
  await expect(page.locator('.tile')).toHaveCount(1)
  await find.fill('Reversed panels')
  await output.selectOption('editable')
  await expect(page.locator('.tile')).toHaveCount(0)
  await find.fill('Crossed canopy ribs')
  await page.locator('.tile').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByText('Save STL')).toHaveCount(0)
  const project = page.waitForEvent('download')
  await sheet.getByText('Save project').click()
  const loaded = readProject(await readFile(await (await project).path(), 'utf8'))
  expect(loaded.features.at(-1)?.profiles).toEqual([1, 3, 5, 6, 8, 10])
  await page.keyboard.press('Escape')
  await find.fill('Quarter cylinder')
  await output.selectOption('surface')
  await page.locator('.tile').filter({ hasText: 'Quarter cylinder' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByText('Save STL')).toHaveCount(0)
  const pending = page.waitForEvent('download')
  await modal.getByText('Save STEP').click()
  const file = await pending
  const data = await readFile(await file.path(), 'utf8')
  expect(data).toContain('=OPEN_SHELL(')
  expect(data).toContain('RATIONAL_B_SPLINE_SURFACE(')
  expect(data).not.toContain('CLOSED_SHELL')
  await page.keyboard.press('Escape')
  await find.fill('Cylindrical normal offset')
  await page.locator('.tile').click()
  await expect(modal.getByText('Save STEP')).toHaveCount(0)
  await expect(modal).toContainText('STEP export is unavailable')
})

test('offline gallery preserves trims, sewn NURBS and intersection previews', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/KernelGallery.html')).href)
  const output = page.getByLabel('Result type')
  await expect(output).toBeVisible({ timeout: 20000 })
  const find = page.getByLabel('Find cases')
  const modal = page.getByRole('dialog')
  async function open(name: string) {
    await find.fill(name)
    await page.locator('.tile').click()
    await expect(modal.getByText('Save project')).toHaveCount(0)
  }
  async function download() {
    const pending = page.waitForEvent('download')
    await modal.getByText('Save STEP').click()
    const file = await pending
    return readFile(await file.path(), 'utf8')
  }
  await output.selectOption('spline')
  await expect(page.locator('.tile')).toHaveCount(6)
  await open('Domed block')
  await expect(modal).toContainText('Integrated NURBS')
  const solid = await download()
  expect(solid).toContain('=CLOSED_SHELL(')
  expect(solid.match(/=EDGE_CURVE\(/g)).toHaveLength(12)
  expect(solid.match(/=B_SPLINE_SURFACE_WITH_KNOTS\(/g)).toHaveLength(6)
  await page.keyboard.press('Escape')
  await output.selectOption('surface')
  await open('Two windows in a sheet')
  const face = await download()
  expect(face.match(/=FACE_BOUND\(/g)).toHaveLength(2)
  expect(face).toContain('=OPEN_SHELL(')
  await page.keyboard.press('Escape')
  await open('Loop between opposed bowls')
  await expect(modal.getByText('Save STEP')).toHaveCount(0)
  const view = modal.locator('canvas')
  const first = await view.screenshot()
  await view.press('ArrowRight')
  expect((await view.screenshot()).equals(first)).toBe(false)
})

test('gallery exposes curved junctions, planar shells and automatically traced branches offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/KernelGallery.html')).href)
  const find = page.getByLabel('Find cases')
  await expect(find).toBeVisible({ timeout: 20000 })
  const modal = page.getByRole('dialog')
  for (const [name, expected] of [
    ['Blended spheres', 'TOROIDAL_SURFACE('],
    ['Four corner radii', 'CYLINDRICAL_SURFACE('],
    ['Rectangular sleeve', '=FACE_BOUND('],
    ['Two rings through a torus', ''],
  ] as const) {
    await find.fill(name)
    await page.locator('.tile').click()
    await expect(modal.getByText('Save project')).toHaveCount(0)
    if (expected) {
      const pending = page.waitForEvent('download')
      await modal.getByText('Save STEP').click()
      const data = await readFile(await (await pending).path(), 'utf8')
      expect(data).toContain('=CLOSED_SHELL(')
      expect(data).toContain(expected)
    } else {
      await expect(modal.getByText('Save STEP')).toHaveCount(0)
      await expect(modal.locator('canvas')).toBeVisible()
    }
    await page.keyboard.press('Escape')
  }
})
