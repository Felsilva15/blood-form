import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

test('reuse a router recipe, switch to a beam and freeze the checked settings offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/BloodForm.html').href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation', exact: true }).click()
  await page.locator('[data-act=cam-router]').click()
  const act = (name: string) => page.locator('[data-lab="' + name + '"]')
  const select = page.locator('[name=sheet_choice]')
  const editor = page.locator('[name=request]')
  const result = page.locator('#lab-result')
  const download = async (name: string) => {
    const next = page.waitForEvent('download')
    await act(name).click()
    return readFile(await (await next).path(), 'utf8')
  }
  await expect(act('library')).toBeVisible({ timeout: 1500 })
  await act('library').click()
  await expect(select).toBeVisible()
  await select.selectOption('Finish 3')
  await act('run').click()
  await expect(result).toContainText('Finish 3')
  await expect(result).toContainText(/240(?:\.0+)? mm\/min/)
  await expect(result.locator('.lab-fixture')).toHaveCount(1)
  const recipe = JSON.parse(await download('export'))
  expect(recipe.tool).toBe('Finish 3')
  expect(recipe.tools).toHaveLength(4)
  await select.selectOption('Fine laser')
  await expect(act('download')).toBeDisabled()
  await expect(act('snapshot')).toBeHidden()
  await act('run').click()
  await expect(result).toContainText('Fine laser')
  const review = JSON.parse(await download('download'))
  expect(review.snapshot.tool.kerf).toEqual(0.5)
  await act('snapshot').click()
  await expect(select).toHaveCount(0)
  const fixed = JSON.parse(await download('export'))
  expect(fixed.process).toBe('laser')
  expect(fixed.tool).toBeUndefined()
  expect(fixed.kerf).toBe(0.5)
  await act('run').click()
  expect(JSON.parse(await download('download')).moves).toEqual(review.moves)
  recipe.parts[0].quantity = 1
  await page.locator('#lab-file').setInputFiles({
    name: 'saved.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(recipe)),
  })
  await expect(select).toBeVisible()
  await act('run').click()
  await expect(result.locator('.lab-piece')).toHaveCount(1)
  await page.locator('#lab-layout').setInputFiles('examples/cam/panels.json')
  await expect(editor).toHaveValue(/zones/)
  await act('run').click()
  await expect(result.locator('.lab-piece')).toHaveCount(3)
  const reapplied = JSON.parse(await download('download'))
  expect(reapplied.snapshot.tool.name).toBe('Finish 3')
  expect(JSON.parse(reapplied.snapshot.job).zones).toHaveLength(2)
  await select.selectOption('Plasma 1')
  await act('run').click()
  await expect(result).toContainText(/vacuum/)
  await select.selectOption('')
  recipe.tools[1].name = 'Straight 4'
  await editor.fill(JSON.stringify(recipe))
  await act('run').click()
  await expect(result).toContainText(/ambiguous/i)
  await expect(act('download')).toBeDisabled()
})

test('layout import preserves the recipe on invalid units and escapes names at phone width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/BloodForm.html').href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation', exact: true }).click()
  await page.locator('[data-act=cam-router]').click()
  const recipe = JSON.parse(await readFile('examples/cam/panel-library.json', 'utf8'))
  recipe.tool = recipe.tools[0].name = 'Straight </option><img src=x>'
  const source = JSON.stringify(recipe)
  await page
    .locator('#lab-file')
    .setInputFiles({ name: 'recipe.json', mimeType: 'application/json', buffer: Buffer.from(source) })
  const request = page.locator('[name=request]')
  await expect(request).toHaveValue(source)
  const layout = { ...recipe, units: 'inch' }
  await page.locator('#lab-layout').setInputFiles({
    name: 'layout.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(layout)),
  })
  await expect(page.locator('#lab-result')).toContainText(/mm/)
  await expect(request).toHaveValue(source)
  await page.locator('[data-lab=run]').click()
  await expect(page.locator('#lab-result')).toContainText(recipe.tool)
  await expect(page.locator('#lab-form img')).toHaveCount(0)
  await expect(page.locator('[data-lab=download]')).toBeEnabled()
  const overflow = await page.locator('#lab-form').evaluate((f) => f.scrollWidth - f.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})
