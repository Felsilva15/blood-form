import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function svg(page: Page, row: string) {
  await button(page, row).click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Export profile SVG')
  const download = page.waitForEvent('download')
  await button(page, 'Export profile SVG').click()
  const f = await download
  expect(f.suggestedFilename()).toBe(row + '.svg')
  const markup = await readFile(await f.path(), 'utf8')
  return page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
    const root = doc.documentElement
    return {
      tag: root.localName,
      width: root.getAttribute('width'),
      height: root.getAttribute('height'),
      circles: doc.querySelectorAll('circle').length,
      rects: doc.querySelectorAll('rect').length,
      paths: doc.querySelectorAll('path').length,
    }
  }, markup)
}
test('selected profile, linked extrusion pattern and guide download SVG with real millimeter bounds', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Encoders',
    features: [
      feature({ name: 'Disk', shape: 1, width: 46, depth: 4 }),
      feature({ name: 'Center', shape: 1, sketch: true, width: 2 }),
      feature({ name: 'Two bores', profile: 2, cut: true, through: true, nx: 2, dx: 6 }),
      feature({ name: 'Guide', shape: 1, sketch: true, width: 32 }),
      feature({
        name: 'Ports',
        shape: 2,
        width: 12,
        length: 4,
        through: true,
        cut: true,
        nx: 4,
        pattern_follow: true,
        pattern_guide: 4,
      }),
    ],
  })
  await expect(page.locator('#tools')).not.toContainText('SVG')
  expect(await svg(page, 'Center')).toMatchObject({ tag: 'svg', circles: 1, width: '2.0mm', height: '2.0mm' })
  expect(await svg(page, 'Two bores')).toMatchObject({
    tag: 'svg',
    circles: 2,
    width: '8.0mm',
    height: '2.0mm',
  })
  expect(await svg(page, 'Ports')).toMatchObject({ tag: 'svg', rects: 4, width: '36.0mm', height: '36.0mm' })
})
