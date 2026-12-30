import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('assembly section drawings save, reopen and follow edited and suppressed occurrences offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const pose = { x: 0, y: 0, z: 0, angle: 0 }
  await openProject(page, {
    ...empty(),
    name: 'Coupling',
    start_in_assembly: true,
    features: [feature({ width: 20, length: 12, depth: 8 })],
    instances: [pose, { ...pose, x: 26, angle: 20 }, { ...pose, z: 500, suppressed: true }],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const select = page.getByRole('combobox', { name: 'Section view' })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const open = async (name = 'Drawing sheets') => {
    await button('Search commands').click()
    await page.getByPlaceholder('Search tools…').fill(name)
    await button(name).click()
  }
  const get = async (name: string) => {
    const event = page.waitForEvent('download')
    await button(name).click()
    return readFile(await (await event).path(), 'utf8')
  }
  await open('Export drawing DXF')
  await expect(select).toHaveValue('none')
  await select.selectOption('2')
  const raw = await get('Export DXF')
  expect(raw.match(/\nHATCH\n/g)).toHaveLength(2)
  expect(raw).toContain('Z = 4 mm')
  await open()
  await page.getByLabel('Sheet name').fill('Cutaway')
  await select.selectOption('2')
  await field('Section position').fill('25')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const doc = readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  expect(doc.drawing_sheets?.[0].section).toEqual({ axis: 2, percent: 25 })
  doc.instances[1].suppressed = true
  doc.instances[0].z = 30
  await openProject(page, { ...doc, start_in_assembly: true })
  await open()
  await button('Edit Cutaway').click()
  await expect(select).toHaveValue('2')
  expect(Number(await field('Section position').inputValue())).toBe(25)
  const updated = await get('Export Cutaway')
  expect(updated).toContain('Z = 32 mm')
  expect(updated.match(/\nHATCH\n/g)).toHaveLength(1)
  expect(updated).toContain('8\nFRAME\n')
})

test('overlapping assembly sections leave the previous drawing unchanged', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const pose = { x: 0, y: 0, z: 0, angle: 0 }
  await openProject(page, {
    ...empty(),
    name: 'Overlap',
    start_in_assembly: true,
    features: [feature({ width: 20, length: 12, depth: 8 })],
    instances: [pose, { ...pose, x: 15 }],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const open = async () => {
    await button('Search commands').click()
    await page.getByPlaceholder('Search tools…').fill('Drawing sheets')
    await button('Drawing sheets').click()
  }
  await open()
  await page.getByLabel('Sheet name').fill('Overlap check')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  const previous = await saved()
  await open()
  await button('Edit Overlap check').click()
  await page.getByRole('combobox', { name: 'Section view' }).selectOption('2')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('overlap at this section')
  expect(await saved()).toEqual(previous)
})
