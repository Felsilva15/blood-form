import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'
import { sectionEntities } from './section-dxf.ts'

function editor(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
  const open = async (name = 'Drawing sheets') => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const download = async (name: string) => {
    const file = page.waitForEvent('download')
    await button(name).click()
    return readFile(await (await file).path(), 'utf8')
  }
  const stored = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  return { button, field, select, open, download, stored }
}
const block = feature({ name: 'Block', width: 40, length: 20, depth: 12 })
const cut = feature({ name: 'Window', width: 12, length: 8, through: true, cut: true })

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('a saved detail follows its parent after reload and editing, while invalid changes preserve it', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Bracket', features: [block, cut] })
  const { button, field, select, open, download, stored } = editor(page)
  await open()
  await page.getByLabel('Sheet name').fill('Magnified edge')
  await expect(select('Detail view')).toHaveValue('None')
  await expect(field('Center from left')).toBeHidden()
  await select('Detail view').selectOption('Front')
  await field('Scale').fill('0.5')
  await field('Center from bottom').fill('50')
  await field('Detail diameter').fill('16')
  await field('Magnification').fill('3')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const doc = await stored()
  expect(doc.drawing_sheets?.[0].detail).toEqual({
    view: 'Front',
    u: 50,
    v: 50,
    diameter: 16,
    magnification: 3,
  })
  await page.reload()
  await open()
  await button('Edit Magnified edge').click()
  await expect(select('Detail view')).toHaveValue('Front')
  expect(Number(await field('Magnification').inputValue())).toBe(3)
  await field('Detail diameter').fill('6')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('no drawing edges')
  await field('Magnification').fill('1')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('magnification')
  expect(await stored()).toEqual(doc)
  const first = await download('Export Magnified edge')
  expect(first).toContain('DETAIL B   Front   SCALE 1.5x')
  expect(sectionEntities(first).layer('DETAIL_VISIBLE')).toHaveLength(2)
  expect(sectionEntities(first).layer('DETAIL_HIDDEN')).toHaveLength(2)
  await button('Block').dblclick()
  await field('Height').fill('18')
  await button('Accept').click()
  await open()
  const next = await download('Export Magnified edge')
  expect(sectionEntities(next).layer('DETAIL_VISIBLE')).toHaveLength(0)
  expect(sectionEntities(next).layer('DETAIL_HIDDEN')).toHaveLength(2)
  await open()
  await button('Edit Magnified edge').click()
  await select('Detail view').selectOption('None')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await stored()).drawing_sheets?.[0].detail).toBeUndefined()
})

test('quick export uses assembly projection, optional section and hidden line mode with no edits', async ({
  page,
}) => {
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  await openProject(page, {
    ...empty(),
    name: 'Members',
    start_in_assembly: true,
    features: [block, cut],
    instances: [origin, { ...origin, x: 60 }],
  })
  const { button, field, select, open, download, stored } = editor(page)
  const before = await stored()
  await open('Export drawing DXF')
  await select('Detail view').selectOption('Top')
  await field('Center from left').fill('50')
  await field('Center from bottom').fill('50')
  await field('Detail diameter').fill('16')
  await select('Hidden edges').selectOption('no')
  await select('Section view').selectOption('2')
  await button('Export DXF').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('no drawing edges')
  await field('Center from left').fill('80')
  const text = await download('Export DXF')
  expect(sectionEntities(text).layer('DETAIL_VISIBLE')).toHaveLength(4)
  expect(text).not.toContain('DETAIL_HIDDEN')
  expect(text).toContain('SECTION A-A')
  expect(text).toContain('DETAIL B   Top   SCALE 2x')
  expect(await stored()).toEqual(before)
})
