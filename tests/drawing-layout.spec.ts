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

test('a saved layout survives reload, rejects conflicting changes and updates projected lengths after a feature edit', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Channel', features: [block, cut] })
  const { open, button, field, select, download, stored } = editor(page)
  const layout = () => page.getByText('View layout', { exact: true }).click()
  await open()
  await page.getByLabel('Sheet name').fill('Drilling')
  await select('Dimensions').selectOption('yes')
  await expect(field('Top X')).toBeHidden()
  await layout()
  await expect(field('Section X')).toBeHidden()
  await field('Top X').fill('60')
  await field('Top Y').fill('143')
  await field('Top scale').fill('1.5')
  await page.getByLabel('Top note', { exact: true }).fill('Drill & clean')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const saved = await stored()
  expect(saved.drawing_sheets![0].views).toEqual([
    { view: 'Top', x: 60, y: 143, scale: 1.5, note: 'Drill & clean' },
  ])
  await page.reload()
  await open()
  await button('Edit Drilling').click()
  await layout()
  expect(await field('Top scale').inputValue()).toBe('1.5')
  await expect(page.getByLabel('Top note', { exact: true })).toHaveValue('Drill & clean')
  await field('Top Y').fill('60')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('overlap')
  await field('Top Y').fill('190')
  await button('Save sheet').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('fit')
  expect(await stored()).toEqual(saved)
  const first = await download('Export Drilling')
  expect(first).toContain('Drill & clean')
  const width = (text: string) =>
    Math.max(
      ...sectionEntities(text)
        .layer('TOP_VISIBLE')
        .flatMap((e) => [Number(e.get(10)?.[0]), Number(e.get(11)?.[0])]),
    )
  expect(width(first)).toBe(120)
  await button('Block').dblclick()
  await field('Width').fill('52')
  await button('Accept').click()
  await open()
  expect(width(await download('Export Drilling'))).toBe(138)
  await open()
  await button('Edit Drilling').click()
  await layout()
  for (const name of ['Top scale', 'Top X', 'Top Y']) await field(name).clear()
  await page.getByLabel('Top note', { exact: true }).clear()
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await stored()).drawing_sheets![0].views).toBeUndefined()
})

test('quick assembly export relocates and scales the cut separately from its parent without changing the document', async ({
  page,
}) => {
  const a = { x: 0, y: 0, z: 0, angle: 0 }
  await openProject(page, {
    ...empty(),
    name: 'Two',
    features: [block],
    start_in_assembly: true,
    instances: [a, { ...a, y: 40 }],
  })
  const { open, field, select, download, stored } = editor(page)
  const before = await stored()
  await open('Export drawing DXF')
  await select('Section view').selectOption('0')
  await page.getByText('View layout', { exact: true }).click()
  await field('Front X').fill('-60')
  await field('Front Y').fill('12')
  await field('Front scale').fill('2')
  await field('Section X').fill('280')
  await field('Section Y').fill('-10')
  await field('Section scale').fill('1.5')
  await page.getByLabel('Section note', { exact: true }).fill('Keep faces parallel')
  const data = await download('Export DXF')
  const { layer } = sectionEntities(data)
  expect(layer('SECTION_HATCH')).toHaveLength(2)
  expect(data).toContain('Keep faces parallel')
  expect(Number(layer('SECTION_REFERENCE')[0].get(10)![0])).toBe(-20)
  const ys = layer('SECTION_OUTLINE').flatMap((e) => e.get(20)!.map(Number))
  expect(Math.min(...ys)).toBe(-10)
  expect(Math.max(...ys)).toBe(8)
  expect(await stored()).toEqual(before)
})
