import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function open(page: Page, name = 'Part configurations') {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
  await expect(page.getByRole('dialog')).toContainText(name)
}
async function save(page: Page, name: string) {
  await open(page)
  await page.getByLabel('Configuration name').fill(name)
  await button(page, 'Save configuration').click()
  await expect(page.getByRole('dialog')).toBeHidden()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})

test('configurations restore dimensions, expressions and suppression after order changes, even after reload', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Drilled stock',
    features: [
      feature({ name: 'Guide', sketch: true, width: 12 }),
      feature({ name: 'Stock', depth: 8, parameters: 'let span = 40\nwidth = span' }),
      feature({ name: 'Drill', through: true, cut: true, shape: 1, width: 8, hidden: true }),
    ],
  })
  await expect(page.locator('#tools')).not.toContainText('Part configurations')
  await expect(page.locator('#details')).toContainText('6.4 cm³')
  await save(page, 'Standard & plain')
  const base = (await saved(page)).configurations![0]
  expect(base.overrides[1]).toMatchObject({
    feature: 2,
    parameters: 'let span = 40\nwidth = span',
    dimensions: { width: 40, depth: 8 },
  })
  expect(base.overrides[2].hidden).toBe(true)
  await button(page, 'Stock').click()
  await page.getByTitle('Move earlier').click()
  expect((await saved(page)).features[0].name).toBe('Stock')
  await open(page, 'Parameters')
  await page.getByRole('combobox', { name: 'Feature' }).selectOption('0')
  await page.getByLabel('Expressions').fill('')
  await button(page, 'Apply').click()
  await button(page, 'Stock').dblclick()
  await page.getByRole('spinbutton', { name: 'Width', exact: true }).fill('80')
  await button(page, 'Accept').click()
  await button(page, 'Drill').click({ button: 'right' })
  await page.locator('#menu').getByRole('button', { name: 'Unsuppress', exact: true }).click()
  expect((await saved(page)).features[2].hidden).toBe(false)
  await save(page, 'Wide')
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const copy = readProject(await readFile(await download.path(), 'utf8'))
  expect(copy.configurations).toEqual((await saved(page)).configurations)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Drilled stock')
  await open(page)
  await button(page, 'Apply Standard & plain').click()
  await expect(page.locator('#details')).toContainText('6.4 cm³')
  const restored = (await saved(page)).features
  expect(restored[0]).toMatchObject({ name: 'Stock', width: 40, parameters: 'let span = 40\nwidth = span' })
  expect(restored[1]).toMatchObject({ name: 'Guide', width: 12 })
  expect(restored[2].hidden).toBe(true)
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page)).features[0].width).toBe(80)
  await page.locator('header [data-act=redo]').click()
  await open(page)
  await button(page, 'Apply Wide').click()
  const wide = (await saved(page)).features
  expect(wide[0].width).toBe(80)
  expect(wide[0].parameters).toBeUndefined()
  expect(wide[2].hidden).toBe(false)
  await save(page, 'WIDE')
  expect((await saved(page)).configurations?.map((c) => c.name)).toEqual(['Standard & plain', 'WIDE'])
  await open(page)
  await button(page, 'Delete WIDE').click()
  expect((await saved(page)).configurations?.length).toBe(1)
})

test('a failed kernel rebuild leaves the current part and the configuration intact', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Limit',
    features: [feature({ name: 'Plate', width: 20 })],
    configurations: [
      {
        name: 'Too thin',
        overrides: [{ feature: 1, dimensions: { width: 0 }, parameters: '', hidden: false }],
      },
    ],
  })
  const before = await saved(page)
  await open(page)
  await button(page, 'Apply Too thin').click()
  await expect(page.locator('#configuration-feedback')).toContainText('0.01 mm')
  await button(page, 'Close').click()
  expect(await saved(page)).toEqual(before)
  await switchWorkspace(page, 'Assemble')
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('configurations')
  await expect(button(page, 'Part configurations')).toHaveCount(0)
})

test('the project keeps linked profile dimensions at their source, rejects stale fields and escapes labels', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Linked',
    features: [
      feature({ name: 'Outline', sketch: true, width: 25.4, length: 8.125 }),
      feature({ name: 'Raise', profile: 1, depth: 3.175, inch: true }),
    ],
    configurations: [
      {
        name: 'Old dimensions',
        overrides: [{ feature: 2, dimensions: { width: 12 }, parameters: '', hidden: false }],
      },
    ],
  })
  await save(page, '<Profile>')
  const part = await saved(page)
  const overrides = part.configurations![1].overrides
  expect(overrides[0].dimensions).toMatchObject({ width: 25.4, length: 8.125 })
  expect(overrides[0].dimensions.depth).toBeUndefined()
  expect(overrides[1].dimensions.depth).toBe(3.175)
  expect(overrides[1].dimensions.width).toBeUndefined()
  await open(page)
  await expect(button(page, 'Apply <Profile>')).toBeVisible()
  await expect(page.locator('dialog profile')).toHaveCount(0)
  await button(page, 'Apply Old dimensions').click()
  await expect(page.locator('#configuration-feedback')).toContainText(
    'Raise no longer has the saved dimensions',
  )
  await button(page, 'Close').click()
  expect(await saved(page)).toEqual(part)
})

test('named variants restore constrained sketch dimensions and material in one undoable edit', async ({
  page,
}) => {
  const rules = [
    { kind: 5, a: 0 },
    { kind: 1, a: 0, b: 1 },
    { kind: 2, a: 1, b: 2 },
    { kind: 1, a: 2, b: 3 },
    { kind: 2, a: 3, b: 0 },
    { kind: 3, a: 0, b: 1, value: 20 },
    { kind: 3, a: 1, b: 2, value: 12 },
  ]
  const baseline = {
    ...empty(),
    name: 'Sizing fixture',
    features: [
      feature({
        name: 'Contour',
        sketch: true,
        shape: 4,
        width: 20,
        length: 12,
        x: 10,
        y: 6,
        path: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 12 },
          { x: 0, y: 12 },
        ],
        constraints: rules,
      }),
      feature({ name: 'Raise', profile: 1, depth: 5 }),
    ],
  }
  await openProject(page, baseline)
  await save(page, 'Small')
  const captured = (await saved(page)).configurations![0]
  expect(captured.material).toBe('Aluminum')
  expect(captured.overrides[0].measures).toEqual([
    { index: 6, key: 'length_1_2', value: 20 },
    { index: 7, key: 'length_2_3', value: 12 },
  ])
  await open(page, 'Parameters')
  await page.getByRole('combobox', { name: 'Feature' }).selectOption('0')
  await expect(page.getByRole('dialog')).toContainText('length_1_2')
  await page.getByLabel('Expressions').fill('let span = 28\nlength_1_2 = span\nlength_2_3 = span / 2')
  await button(page, 'Apply').click()
  await expect(page.locator('#details')).toContainText('1.96 cm³')
  const large = await saved(page)
  expect(large.features[0].constraints?.[5].value).toBe(28)
  await openProject(page, { ...large, name: 'Steel fixture', material: 'Steel' })
  await save(page, 'Large')
  await page.reload()
  await open(page)
  await button(page, 'Apply Small').click()
  await expect(page.locator('#details')).toContainText('1.2 cm³')
  expect((await saved(page)).material).toBe('Aluminum')
  expect((await saved(page)).features[0].constraints).toEqual(rules)
  await page.keyboard.press('Control+z')
  await expect(page.locator('#details')).toContainText('1.96 cm³')
  expect((await saved(page)).material).toBe('Steel')
  const changed = structuredClone(baseline)
  changed.features[0].constraints!.pop()
  await openProject(page, { ...changed, name: 'Changed references', configurations: [captured] })
  await open(page)
  await button(page, 'Apply Small').click()
  await expect(page.locator('#configuration-feedback')).toContainText('saved constraints')
})

test('equation interval configurations restore a linked pipe after editing and reloading', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Variable tube',
    features: [
      feature({ name: 'Route', datum: 62, equation_x: '25*t', equation_y: '0', t_start: -1, t_end: 1 }),
      feature({ name: 'Tube', shell_kind: 45, reference: 1, width: 4, thickness: 1 }),
    ],
  })
  await save(page, 'Short')
  const config = (await saved(page)).configurations![0]
  expect(config.overrides[0].dimensions).toEqual({ t_start: -1, t_end: 1 })
  const volume = await page.locator('#details').innerText()
  await button(page, 'Route').dblclick()
  await page.getByLabel('Start t', { exact: true }).fill('0')
  await page.getByLabel('End t', { exact: true }).fill('4')
  await button(page, 'Accept').click()
  expect(await page.locator('#details').innerText()).not.toEqual(volume)
  await page.reload()
  await open(page)
  await button(page, 'Apply Short').click()
  expect((await saved(page)).features[0]).toMatchObject({ t_start: -1, t_end: 1 })
  expect(await page.locator('#details').innerText()).toEqual(volume)
})
