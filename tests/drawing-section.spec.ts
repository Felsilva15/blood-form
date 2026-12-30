import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('an optional drawing section follows the edited model without changing the project', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Web',
    features: [
      feature({ name: 'Block', width: 40, length: 24, depth: 12 }),
      feature({ name: 'Window', width: 12, length: 8, cut: true, through: true }),
    ],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const select = page.getByRole('combobox', { name: 'Section view' })
  const project = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  const open = async () => {
    await button('Search commands').click()
    await page.getByPlaceholder('Search tools…').fill('Export drawing DXF')
    await button('Export drawing DXF').click()
    await expect(select).toHaveValue('none')
    await select.selectOption('2')
  }
  const download = async () => {
    const file = page.waitForEvent('download')
    await button('Export DXF').click()
    return readFile(await (await file).path(), 'utf8')
  }
  const before = await project()
  await open()
  await field('Section position').fill('100')
  await button('Export DXF').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('between 0 and 100')
  await field('Section position').fill('50')
  await field('Scale').fill('0.5')
  const first = await download()
  expect(first).toContain('SECTION A-A')
  expect(first).toContain('Z = 6 mm')
  expect(first).toContain('SECTION_HATCH')
  expect(first.match(/\nLWPOLYLINE\n/g)).toHaveLength(2)
  expect(await project()).toEqual(before)
  await button('Block').dblclick()
  await field('Height').fill('18')
  await button('Accept').click()
  await open()
  const updated = await download()
  expect(updated).toContain('Z = 9 mm')
  expect(updated).not.toEqual(first)
})
