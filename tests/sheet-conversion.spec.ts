import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('Convert a drilled plate, add material on one edge and bend the other offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const menu = (name: string) => page.getByRole('combobox', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await page.locator('#results').getByRole('button', { name, exact: true }).click({ timeout: 3500 })
  }
  const stored = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const read = async () => readProject(await stored())
  const download = async (name: string) => {
    const pending = page.waitForEvent('download')
    await command(name)
    return readFile(await (await pending).path(), 'utf8')
  }
  await openProject(page, {
    ...empty(),
    name: 'Punched blank',
    features: [
      feature({ name: 'Plate', width: 100, length: 70, depth: 2 }),
      feature({ name: 'Pair', shape: 1, width: 6, x: 43, ny: 2, dy: 24, through: true, cut: true }),
    ],
  })
  const before = await stored()
  await command('Recognize sheet metal')
  await expect(page.getByText('Recognized flat stock')).toBeVisible()
  await button('Done').click()
  expect(await stored()).toBe(before)
  await command('Convert to sheet metal')
  await field('K-factor').fill('0.65')
  await expect(button('Accept')).toBeDisabled()
  await field('K-factor').fill('0.4')
  await button('Accept').click()
  await command('Edge flange')
  await menu('Bend side').selectOption({ label: 'Left' })
  await field('Bend angle').fill('-90')
  await field('Flange length').fill('13')
  await button('Accept').click()
  await command('Sheet bend')
  await expect(menu('Bend side')).toHaveValue('0')
  await field('Flange length').fill('7')
  await expect(button('Accept')).toBeDisabled()
  await field('Flange length').fill('16')
  await button('Accept').click()
  const doc = await read()
  expect(doc.features.map((f) => f.shell_kind)).toEqual([0, 0, 33, 34, 35])
  const dxf = await download('Export developed DXF')
  expect(dxf.match(/\nCIRCLE\n/g)).toHaveLength(2)
  expect(dxf).toContain('BEND_UP')
  expect(dxf).toContain('BEND_DOWN')
  const csv = await download('Export bend table CSV')
  expect(csv.trim().split('\r\n')).toHaveLength(3)
  await command('Part configurations')
  await page.getByLabel('Configuration name').fill('Tray')
  await button('Save configuration').click()
  await page.reload()
  await button(doc.features[3].name).dblclick()
  await field('Flange length').fill('22')
  await button('Accept').click()
  expect(await download('Export developed DXF')).not.toBe(dxf)
  await command('Part configurations')
  await button('Apply Tray').click()
  expect(await download('Export developed DXF')).toEqual(dxf)
  await command('Unfold sheet')
  await button('Accept').click()
  expect((await read()).features[5]).toMatchObject({ shell_kind: 31, reference: 3 })
  await command('Refold sheet')
  expect((await read()).features[5].hidden).toBe(true)
})

test('Refold a new slot on a converted blank and restore its flat state', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await page.locator('#results').getByRole('button', { name, exact: true }).click({ timeout: 3000 })
  }
  const read = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  await openProject(page, {
    ...empty(),
    name: 'Slot',
    features: [
      feature({ name: 'Plate', width: 100, length: 70, depth: 2 }),
      feature({ name: 'Converter', shell_kind: 33, reference: 1, radius: 3, edge_fraction: 0.4 }),
      feature({ name: 'Bend', shell_kind: 35, reference: 2, depth: 18, angle: 90 }),
      feature({ name: 'Blank', shell_kind: 31, reference: 2 }),
      feature({ name: 'Guide', shape: 2, width: 12, length: 4, x: 41, angle: 90, cut: true, through: true }),
    ],
  })
  await command('Refold sheet')
  await button('Accept').click()
  expect((await read()).features[5]).toMatchObject({ shell_kind: 32, reference: 4 })
  const pending = page.waitForEvent('download')
  await command('Export developed DXF')
  const text = await readFile(await (await pending).path(), 'utf8')
  expect(text.match(/\n42\n-1.0\n/g)).toHaveLength(2)
  await command('Unfold sheet')
  expect((await read()).features[5].hidden).toBe(true)
})
