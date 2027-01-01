import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readProject } from '../src/project.ts'
import { startEngine, type CamPlan } from '../src/engine.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const act = (page: Page, action: string) => page.locator(`[data-manager="${action}"]`).click()
const setup = (page: Page) => page.locator('[data-act=cam-manager]').click()
const target = (page: Page) => page.locator('#cam-manager-form select[name=target]')
async function report(page: Page): Promise<CamPlan> {
  await act(page, 'generate')
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  const download = page.waitForEvent('download')
  await page.locator('#cam-download').click()
  return JSON.parse(await readFile(await (await download).path(), 'utf8'))
}

test('model → select CAD targets → two tools → save → edit CAD → regenerate → compare with headless replay', async ({
  page,
}) => {
  const failures: string[] = []
  page.on('pageerror', (e) => failures.push(e.message))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const model = readProject(await readFile('examples/cam/linked-plate.bloodform', 'utf8'))
  delete model.manufacturing
  await openProject(page, model)
  await switchWorkspace(page, 'Manufacturing')
  await setup(page)
  await target(page).selectOption('Tray')
  await expect(target(page)).toHaveValue('Tray')
  await page.locator('summary').filter({ hasText: 'Part features' }).click()
  await act(page, 'link-cut:1')
  await expect(target(page)).toHaveValue('Mounts')
  await page.locator('summary').filter({ hasText: 'Tool ·' }).click()
  await act(page, 'new-tool')
  await page.locator('[name="tool.plunge"]').fill('65')
  await page.locator('summary').filter({ hasText: 'Setup ·' }).click()
  await page.locator('[name="resolution"]').fill('0.25')
  await act(page, 'add-fixture')
  const first = await report(page)
  expect(first.tooling.map((t) => t.tool_id)).toEqual([0, 1])
  expect(first.heights[80 * 240 + 120]).toBe(-5)
  expect(first.heights[24 * 240 + 24]).toBe(-10)
  const recipes = page.locator('summary').filter({ hasText: 'Local recipes' })
  await recipes.click()
  await page.locator('[name=recipe_name]').fill('Repeated plate')
  await act(page, 'store-recipe')
  await expect(recipes).toContainText('1')
  await act(page, 'delete')
  await recipes.click()
  await act(page, 'load-recipe')
  await expect(page.locator('[data-manager="select:1"]')).toBeVisible()
  await act(page, 'save')
  await expect(page.locator('#cam-manager-form')).toBeHidden()
  await switchWorkspace(page, 'Model')
  await page.locator('#tree .row').filter({ hasText: 'Tray' }).dblclick()
  await page.locator('[data-key=depth]').fill('3')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await setup(page)
  await expect(page.locator('#cam-canvas')).toHaveCount(0)
  const updated = await report(page)
  expect(updated.heights[80 * 240 + 120]).toBe(-3)
  expect(updated.removed).toBeLessThan(first.removed)
  const restored = readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const engine = await startEngine(await readFile('src/bloodform.wasm'))
  expect(restored.manufacturing?.part).toBe(true)
  expect(updated).toEqual(engine.planCam(restored.manufacturing!.job, restored.features))
  expect(failures).toEqual([])
})
