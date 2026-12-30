import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, readProject } from '../src/project.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { openProject } from './open-project'

async function demo(page: Page, id: number) {
  const kernel = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(kernel.read(id - 1, 3)))
  await openProject(page, doc)
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function command(page: Page, name: string) {
  await button(page, 'Search commands').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
  await expect(page.getByLabel('Sheet', { exact: true })).toBeVisible()
}
async function file(page: Page, kind: string) {
  const ready = page.waitForEvent('download', { timeout: 8000 })
  await button(page, 'Export ' + kind).click()
  const download = await ready
  expect(download.suggestedFilename().endsWith('.' + kind.toLowerCase())).toBeTruthy()
  return readFile(await download.path())
}
const state = (page: Page) => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
const sheet = (page: Page) => page.getByLabel('Sheet', { exact: true })
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('reopened rail sheets print at full media size and export together or individually', async ({
  page,
}) => {
  await demo(page, 317)
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printed = 'true'
    }
  })
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Slide rail drawing set')
  const before = await state(page)
  await command(page, 'Export drawing PDF')
  await expect(sheet(page)).toHaveValue('all')
  const pdf = await file(page, 'PDF')
  expect(pdf.toString()).toMatch(/\/Count 2[\s\S]*\(Shop\)[\s\S]*\(Outline\)/)
  for (const [index, name, w, h] of [
    [0, 'Shop', 2520, 1782],
    [1, 'Outline', 1676, 1295],
  ] as const) {
    await command(page, 'Export drawing SVG')
    await sheet(page).selectOption(String(index))
    expect((await file(page, 'SVG')).toString()).toContain('<title>' + name + '</title>')
    await command(page, 'Export drawing PNG')
    await sheet(page).selectOption(String(index))
    const png = await file(page, 'PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([w, h])
  }
  await command(page, 'Print drawing sheets')
  await button(page, 'Print').click()
  const print = page.frameLocator('iframe')
  await expect(print.locator('html')).toHaveAttribute('data-printed', 'true')
  await expect(print.locator('img')).toHaveCount(2)
  const sizes = await print.locator('img').evaluateAll((imgs) =>
    imgs.map((img) => {
      const { width, height } = img.getBoundingClientRect()
      return [Math.round((width * 25.4) / 96), Math.round((height * 25.4) / 96)]
    }),
  )
  expect(sizes).toEqual([
    [420, 297],
    [279, 216],
  ])
  await page.evaluate(() =>
    document.querySelector('iframe')!.contentWindow!.dispatchEvent(new Event('afterprint')),
  )
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(await state(page)).toEqual(before)
})

test('raster and auxiliary views keep scale and report a bad normal without mutating history', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Fixture',
    features: [feature({ width: 40, length: 24, depth: 12 })],
  })
  const before = await state(page)
  await command(page, 'Export drawing PNG')
  await page.getByLabel('Scale', { exact: true }).fill('0.5')
  const bytes = await file(page, 'PNG')
  expect(bytes.readUInt32BE(41)).toBe(6000)
  const width = bytes.readUInt32BE(16)
  const raw = inflateSync(bytes.subarray(62, 62 + bytes.readUInt32BE(54)))
  // Exclude the frame, then measure horizontal runs between antialiased ends.
  const spans: number[] = []
  for (let y = 200; y < 1050; y++) {
    let n = 0
    for (let x = 250; x < width - 250; x++) {
      if (raw[y * (width + 1) + 1 + x] < 128) n++
      else if (n) {
        spans.push(n)
        n = 0
      }
    }
  }
  expect(spans.filter((n) => Math.abs(n - 120) <= 2).length).toBeGreaterThanOrEqual(4)
  await command(page, 'Export drawing SVG')
  await sheet(page).selectOption('auxiliary')
  for (const key of ['X', 'Y', 'Z']) await page.getByLabel('Normal ' + key).fill('0')
  await button(page, 'Export SVG').click()
  await expect(page.locator('dialog [role=alert]').first()).toContainText('normal')
  await page.getByLabel('Normal Z').fill('1')
  await page.getByLabel('Roll').fill('90')
  expect((await file(page, 'SVG')).toString()).toContain('AUX_VISIBLE')
  expect(await state(page)).toEqual(before)
})

test('the drawing sheet selector offers fabrication views for parts and annotated lists for assemblies', async ({
  page,
}) => {
  await demo(page, 297)
  await command(page, 'Export drawing SVG')
  await sheet(page).selectOption('flat')
  const flat = (await file(page, 'SVG')).toString()
  expect(flat).toContain('BEND_TABLE')
  expect(flat).toContain('CUT')
  await demo(page, 333)
  await command(page, 'Export drawing SVG')
  await sheet(page).selectOption('parts')
  const list = (await file(page, 'SVG')).toString()
  expect(list.match(/<circle data-layer="BOM_BALLOONS"/g)).toHaveLength(3)
  expect(list).toContain('BOM_TABLE')
  expect(list).toContain('Bushing')
})
