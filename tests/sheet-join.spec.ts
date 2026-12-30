import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'
import { panels } from './sheet-stock.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 3000 })
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
for (const [name, datum] of [
  ['Blend surface', 42],
  ['Match surface', 43],
  ['Midsurface', 44],
  ['Extend surface edge', 45],
] as const) {
  test(name + ' edits linked sheets, reloads and exports from the existing inspector', async ({ page }) => {
    await openProject(page, { ...empty(), name: 'Panels', features: panels })
    await choose(page, name)
    const accept = button(page, 'Accept')
    const field = (label: string) => page.getByLabel(label, { exact: true })
    if (datum === 45) {
      await field('First sheet').selectOption('2')
      await field('First edge').selectOption('3')
      await field('Extension ratio').fill('0.5')
    } else {
      const second = field(datum === 43 ? 'Fixed sheet' : 'Second sheet')
      await second.selectOption('2')
      await expect(accept).toBeDisabled()
      await second.selectOption('5')
      if (datum === 44) {
        await field('Fraction').fill('1')
        await expect(accept).toBeDisabled()
        await field('Fraction').fill('0.25')
      } else {
        await field(datum === 42 ? 'First continuity' : 'Continuity').selectOption('2')
        if (datum === 42) await field('Second continuity').selectOption('0')
        await field(datum === 42 ? 'First tension' : 'Tension').fill('0.6')
      }
    }
    await expect(accept).toBeEnabled()
    await accept.click()
    const f = (await saved(page)).features.at(-1)!
    expect(f.datum).toBe(datum)
    expect(f.profiles).toEqual(datum === 45 ? [2] : [2, 5])
    if (datum === 45) expect(f.sheet_edge).toBe(3)
    if (datum === 44) expect(f.edge_fraction).toBe(0.25)
    else expect(f.tension).toBe(datum === 45 ? 0.5 : 0.6)
    if (datum === 42) expect(f.target_continuity).toBe(0)
    await page.reload()
    await expect(page.locator('#tree .row')).toHaveCount(6)
    const row = button(page, name + ' 1')
    await row.click()
    const download = page.waitForEvent('download')
    await choose(page, 'Export surface STEP')
    const text = await readFile(await (await download).path(), 'utf8')
    expect(text.match(/=ADVANCED_FACE\(/g)).toHaveLength(1)
    await row.dblclick()
    await expect(accept).toBeEnabled()
  })
}

test('Surface continuity picks the edited seam, clears stale values and leaves the history alone', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Study', features: panels })
  await choose(page, 'Blend surface')
  await button(page, 'Accept').click()
  const before = await saved(page)
  await button(page, 'Blend surface 1').click()
  await choose(page, 'Surface continuity')
  const out = page.locator('#continuity-values')
  await expect(out).toContainText('17 samples')
  await expect(out).toContainText('Normal curvature')
  await expect(page.getByLabel('Second sheet', { exact: true })).toHaveValue('4')
  await page.getByLabel('Edge direction').selectOption('1')
  await expect(out).toBeEmpty()
  await button(page, 'Measure').and(page.locator('dialog button')).click()
  await expect(out).toContainText('30.000000 mm')
  await button(page, 'Done').click()
  expect((await saved(page)).features).toEqual(before.features)
})

test('Blend default tensions restore through named configurations after a driven edit', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Bridge',
    features: [...panels, feature({ name: 'Fairing', datum: 42, profiles: [2, 5] })],
  })
  await choose(page, 'Part configurations')
  await page.getByLabel('Configuration name').fill('Balanced')
  await button(page, 'Save configuration').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const doc = await saved(page)
  expect(doc.configurations![0].overrides.at(-1)?.dimensions).toEqual({ tension: 1, target_tension: 1 })
  await button(page, 'Fairing').click()
  await choose(page, 'Parameters')
  await page.getByRole('combobox', { name: 'Feature' }).selectOption('5')
  await page.getByLabel('Expressions').fill('tension = 3/4\ntarget_tension = 1/2')
  await button(page, 'Apply').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await button(page, 'Fairing').dblclick()
  await expect(page.getByLabel('First tension')).toHaveValue('0.75')
  await expect(page.getByLabel('Second tension')).toHaveAttribute('readonly', '')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Bridge')
  await choose(page, 'Part configurations')
  await button(page, 'Apply Balanced').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const f = (await saved(page)).features.at(-1)!
  expect(f.tension).toEqual(1)
  expect(f.target_tension).toEqual(1)
  expect(f.parameters ?? '').toEqual('')
})

test('Fair and morph preserve boundaries, regenerate through edit and export the deformed face', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Form', features: panels.slice(0, 2) })
  const accept = button(page, 'Accept')
  const field = (label: string) => page.getByLabel(label, { exact: true })
  await choose(page, 'Fair surface')
  await field('Preserve at edges').selectOption('0')
  await field('Strength').fill('2')
  await accept.click()
  await choose(page, 'Morph surface')
  await expect(field('Source sheet')).toHaveValue('3')
  await field('Handle U').fill('0')
  await expect(accept).toBeDisabled()
  await field('Handle U').fill('0.4')
  await field('Handle V').fill('0.6')
  await field('Move Z').fill('2')
  await field('Spread').fill('1.5')
  await accept.click()
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(4)
  const f = (await saved(page)).features[3]
  expect(f).toMatchObject({ datum: 51, offset_x: 0.4, offset_y: 0.6, z: 2, tension: 1.5 })
  await button(page, 'Fair surface 1').dblclick()
  await field('Strength').fill('0.5')
  await accept.click()
  await button(page, 'Morph surface 1').click()
  const event = page.waitForEvent('download')
  await choose(page, 'Export surface STEP')
  const text = await readFile(await (await event).path(), 'utf8')
  expect(text.match(/=ADVANCED_FACE\(/g)).toHaveLength(1)
})
