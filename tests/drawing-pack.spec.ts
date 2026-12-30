import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type DrawingSheet } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const plate = feature({ name: 'Plate', width: 40, length: 20, depth: 10 })
const sheet: DrawingSheet = {
  name: 'Top plate',
  revision: 'D',
  paper: 'A4',
  scale: 1,
  dimensions: true,
  hidden: false,
  assembly: false,
  views: [
    { view: 'Front', x: 55, y: 66 },
    { view: 'Top', x: 55, y: 66, note: 'Keep & clean', scale: 1.5 },
  ],
}
function controls(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const open = async (name = 'Arrange drawing views') => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const stored = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  return {
    button,
    open,
    stored,
    source: page.getByLabel('Source sheet'),
    scale: page.getByRole('spinbutton', { name: 'Scale', exact: true }),
    alert: page.locator('dialog [role=alert]').first(),
  }
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
test('arranging a conflicting sheet previews without edits, preserves overrides and is undoable', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Guide', features: [plate], drawing_sheets: [sheet] })
  const { button, open, stored, source, scale, alert } = controls(page)
  const before = await stored()
  await open()
  await source.selectOption({ label: 'Top plate' })
  await scale.fill('30')
  await button('Preview layout').click()
  await expect(alert).toContainText('fit')
  expect(await stored()).toEqual(before)
  await scale.fill('1.25')
  await button('Preview layout').click()
  const image = page.getByRole('img', { name: 'Drawing preview' })
  await expect(image).toBeVisible()
  await image.evaluate((node: HTMLImageElement) => node.decode())
  expect(await stored()).toEqual(before)
  await button('Back').click()
  await expect(scale).toHaveValue('1.25')
  await button('Preview layout').click()
  await button('Update sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const edited = (await stored()).drawing_sheets![0]
  expect(edited).toMatchObject({ scale: 1.25, revision: 'D', paper: 'A4', name: 'Top plate' })
  expect(edited.views).toHaveLength(3)
  const top = edited.views!.find((v) => v.view === 'Top')!
  const front = edited.views!.find((v) => v.view === 'Front')!
  expect(top).toMatchObject({ scale: 1.5, note: 'Keep & clean', x: front.x })
  expect(top.y!).toBeGreaterThan(front.y!)
  await page.keyboard.press('Control+z')
  expect(await stored()).toEqual(before)
  await page.keyboard.press('Control+Shift+z')
  expect((await stored()).drawing_sheets![0]).toEqual(edited)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Guide')
  expect((await stored()).drawing_sheets![0]).toEqual(edited)
})

test('a one-off assembly arrangement can export DXF without saving a sheet', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Guide',
    features: [plate],
    instances: [{ x: 0, y: 0, z: 0, angle: 0, fixed: true }],
    drawing_sheets: [sheet],
  })
  await switchWorkspace(page, 'Assemble')
  const { button, open, stored, source } = controls(page)
  const before = await stored()
  await open()
  await expect(source.locator('option')).toHaveCount(1)
  await page.getByLabel('Sheet name').fill('One off')
  await button('Preview layout').click()
  const file = page.waitForEvent('download')
  await button('Export DXF').click()
  const dxf = await readFile(await (await file).path(), 'utf8')
  expect(dxf).toContain('One off')
  expect(dxf).toContain('VIEW_LABELS')
  expect(await stored()).toEqual(before)
})
