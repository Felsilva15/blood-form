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
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
function cells(text: string) {
  return sectionEntities(text)
    .layer('HOLE_TABLE')
    .filter((e) => e.get(0)?.[0] === 'TEXT')
    .map((e) => e.get(1)![0])
    .slice(7)
}
const block = feature({ name: 'Plate', width: 80, length: 50, depth: 12 })
test('a linked table survives reopen, rejects a collision, updates after editing and can be cleared', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Bridge',
    features: [block, feature({ name: 'Bore', shape: 1, width: 6, cut: true, through: true, x: 20, y: 5 })],
  })
  const { open, button, field, select, download, stored } = editor(page)
  const toggle = () => page.getByText('Hole table', { exact: true }).click()
  await open()
  await page.getByLabel('Sheet name').fill('Plate data')
  await select('Paper').selectOption('A3')
  await toggle()
  await expect(select('Table zero')).toBeHidden()
  await select('Hole view').selectOption('Top')
  await select('Table zero').selectOption('Center')
  await select('Hole order').selectOption('Columns')
  await select('Table units').selectOption('in')
  await field('Table X').fill('180')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toBeVisible()
  await field('Table Y').fill('105')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const saved = await stored()
  expect(saved.drawing_sheets![0].hole_table).toEqual({
    view: 'Top',
    datum: 'Center',
    sort: 'Columns',
    units: 'in',
    x: 180,
    y: 105,
  })
  await page.reload()
  await open()
  await button('Edit Plate data').click()
  await toggle()
  await expect(select('Hole view')).toHaveValue('Top')
  await expect(select('Table units')).toHaveValue('in')
  expect(Number(await field('Table Y').inputValue())).toBe(105)
  await field('Table X').fill('30')
  await field('Table Y').fill('50')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('overlap')
  expect(await stored()).toEqual(saved)
  expect(cells(await download('Export Plate data'))).toEqual([
    'H01',
    '0.7874016',
    '0.1968504',
    '0.2362205',
    'THRU',
    '-',
  ])
  await button('Bore').dblclick()
  await field('Diameter').fill('8')
  await button('Accept').click()
  await open()
  expect(cells(await download('Export Plate data'))[3]).toBe('0.3149606')
  await open()
  await button('Edit Plate data').click()
  await toggle()
  await select('Hole view').selectOption('None')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await stored()).drawing_sheets![0].hole_table).toBeUndefined()
})
test('quick export requires a real circular opening and leaves the part untouched', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Clevis',
    features: [
      { ...block, depth: 30 },
      feature({
        name: 'Side bore',
        shell_kind: 25,
        reference: 1,
        face: 14,
        cut: true,
        open_face: 1,
        length: 10,
        width: 6,
        thickness: 3,
        depth: 9,
        offset_x: 2,
        offset_y: 1,
      }),
    ],
  })
  const { open, button, select, download, stored } = editor(page)
  const before = await stored()
  await open('Export drawing DXF')
  await page.getByText('Hole table', { exact: true }).click()
  await select('Hole view').selectOption('Top')
  await button('Export DXF').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('holes')
  await select('Hole view').selectOption('Right')
  expect(cells(await download('Export DXF'))).toEqual(['H01', '27', '16', '6', '9', 'CB 10 x 3'])
  expect(await stored()).toEqual(before)
})
