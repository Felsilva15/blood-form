import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { feature, empty, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('saved bore fit follows edits, rejects unavailable rims and shares controls with quick export', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Pivot arm',
    features: [
      feature({ name: 'Arm', shape: 2, width: 50, length: 18, depth: 8 }),
      feature({ name: 'Through bore', shape: 1, width: 6, x: 16, cut: true, through: true }),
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
    const wait = page.waitForEvent('download')
    await button(name).click()
    return readFile(await (await wait).path(), 'utf8')
  }
  const doc = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  await open()
  await page.getByLabel('Sheet name').fill('Bearing fit')
  await expect(select('Circular feature')).toBeHidden()
  await select('Dimensions').selectOption({ label: 'Diameter' })
  await select('Circular feature').selectOption('2')
  await field('Upper tolerance').fill('0.02')
  await field('Scale').fill('2')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await doc()).drawing_sheets?.[0].annotation).toEqual({
    axis: 3,
    from: 2,
    to: 0,
    upper: 0.02,
    lower: 0,
    rim: 1,
  })
  await page.reload()
  await open()
  await button('Edit Bearing fit').click()
  await expect(select('Circular feature')).toHaveValue('2')
  await expect(field('Rim number')).toHaveValue('1')
  await expect(select('Measure from')).toBeHidden()
  await field('Rim number').fill('2')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('visible circle')
  expect(await download('Export Bearing fit')).toContain('%%c6 +0.02/-0')
  await button('Through bore').dblclick()
  await field('Diameter').fill('7')
  await button('Accept').click()
  await open()
  expect(await download('Export Bearing fit')).toContain('%%c7 +0.02/-0')
  const before = await doc()
  await open('Export drawing DXF')
  await select('Dimensions').selectOption({ label: 'Radius' })
  await select('Circular feature').selectOption('1')
  await field('Rim number').fill('2')
  await select('Dimensions').selectOption({ label: 'Linear X' })
  await expect(select('Circular feature')).toBeHidden()
  await expect(select('Measure from')).toBeVisible()
  await select('Dimensions').selectOption({ label: 'Radius' })
  await expect(field('Rim number')).toHaveValue('2')
  const file = await download('Export DXF')
  expect(file).toContain('AcDbRadialDimension')
  expect(file).toContain('\n1\nR9\n')
  expect(await doc()).toEqual(before)
})
