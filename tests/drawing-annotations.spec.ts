import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { feature, empty, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'
test('a sheet keeps linked points and tolerance after reload and follows the edited datum', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Pattern',
    features: [
      feature({ name: 'Block', width: 40, length: 24, depth: 12 }),
      feature({ name: 'Start pin', datum: 3, x: -10, y: -4, z: 2 }),
      feature({ name: 'End pin', datum: 3, x: 11, y: 5, z: 9 }),
    ],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
  const open = async (name = 'Drawing sheets') => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const download = async (name: string) => {
    const file = page.waitForEvent('download')
    await button(name).click()
    return readFile(await (await file).path(), 'utf8')
  }
  await open()
  await page.getByLabel('Sheet name').fill('Pin spacing')
  await expect(select('Measure from')).toBeHidden()
  await select('Dimensions').selectOption('0', { timeout: 3000 })
  await select('Measure from').selectOption('2')
  await select('Measure to').selectOption('3')
  await field('Upper tolerance').fill('0.03')
  await field('Lower tolerance').fill('0.01')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const doc = readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  expect(doc.drawing_sheets?.[0].annotation).toEqual({ axis: 0, from: 2, to: 3, upper: 0.03, lower: 0.01 })
  await page.reload()
  await open()
  await button('Edit Pin spacing').click()
  await expect(select('Dimensions')).toHaveValue('0')
  await expect(select('Measure to')).toHaveValue('3')
  await expect(field('Upper tolerance')).toHaveValue('0.03')
  await field('Lower tolerance').fill('-1')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('tolerance')
  expect(await download('Export Pin spacing')).toContain('21 +0.03/-0.01')
  await button('End pin').dblclick()
  await field('Origin X').fill('7')
  await button('Accept').click()
  await open()
  expect(await download('Export Pin spacing')).toContain('17 +0.03/-0.01')
  await open('Export drawing DXF')
  await select('Dimensions').selectOption('1')
  await select('Measure from').selectOption('2')
  await select('Measure to').selectOption('3')
  expect(await download('Export DXF')).toContain('\n1\n9\n')
})

test('an assembly linear dimension uses solved extents and can be changed back to Overall', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const pos = { x: 0, y: 0, z: 0, angle: 0 }
  await openProject(page, {
    ...empty(),
    name: 'Gauge',
    start_in_assembly: true,
    features: [feature({ width: 10, length: 12, depth: 5 })],
    instances: [pos, { ...pos, x: 50 }, { ...pos, x: 100, suppressed: true }],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const open = async () => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill('Drawing sheets')
    await button('Drawing sheets').click()
  }
  await open()
  await page.getByLabel('Sheet name').fill('Span')
  await page.getByLabel('Dimensions', { exact: true }).selectOption('0')
  await expect(page.getByLabel('Measure from')).toHaveCount(0)
  for (const label of ['Upper tolerance', 'Lower tolerance']) await page.getByLabel(label).fill('0.05')
  await button('Save sheet').click()
  await open()
  const download = page.waitForEvent('download')
  await button('Export Span').click()
  const file = await readFile(await (await download).path(), 'utf8')
  expect(file).toContain('60 %%p0.05')
  await open()
  await button('Edit Span').click()
  await page.getByLabel('Dimensions', { exact: true }).selectOption('yes')
  await expect(page.getByLabel('Upper tolerance')).toBeHidden()
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const doc = readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  expect(doc.drawing_sheets?.[0].annotation).toBeUndefined()
  expect(doc.drawing_sheets?.[0].dimensions).toBe(true)
})
