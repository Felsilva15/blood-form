import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 3000 })
}
async function exportGuide(page: Page, name: string) {
  await button(page, name).click()
  const download = page.waitForEvent('download')
  await choose(page, 'Export curve DXF')
  return readFile(await (await download).path(), 'utf8')
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('a common tangent follows the picked pair and persists the branch and side', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Belt',
    features: [
      feature({ name: 'First wheel', shape: 1, sketch: true, width: 12 }),
      feature({ name: 'Second wheel', shape: 1, sketch: true, width: 8, x: 20 }),
      feature({ name: 'Overlapping', shape: 1, sketch: true, width: 8, x: 7 }),
    ],
  })
  const accept = button(page, 'Accept')
  await button(page, 'First wheel').click()
  await button(page, 'Second wheel').click({ modifiers: ['ControlOrMeta'] })
  await choose(page, 'Common tangent')
  await expect(page.getByLabel('First curve')).toHaveValue('1')
  const second = page.getByLabel('Second curve')
  await expect(second).toHaveValue('2')
  await button(page, 'Internal').click()
  await second.selectOption('3')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('external tangent')
  await button(page, 'External').click()
  await expect(accept).toBeEnabled()
  await second.selectOption('2')
  await button(page, 'Internal').click()
  await button(page, 'Other side').click()
  await accept.click()
  await page.reload()
  expect((await saved(page)).features[3]).toMatchObject({
    datum: 60,
    reference: 1,
    reference_b: 2,
    symmetric: true,
    reverse: true,
  })
  const dxf = await exportGuide(page, 'Common tangent 1')
  const contact = dxf.match(/\n10\n([^\n]+)\n20\n([^\n]+)/)!
  expect(Number(contact[1])).toBeCloseTo(3, 6)
  expect(Number(contact[2])).toBeCloseTo(-Math.sqrt(27), 6)
  await button(page, 'Common tangent 1').dblclick()
  await button(page, 'External').click()
  await accept.click()
  expect((await saved(page)).features[3].symmetric).toBe(false)
})
test('a guide tangent rejects a corner, then commits a length and a reversed direction', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Bent guide',
    features: [
      feature({
        name: 'Guide',
        datum: 39,
        rail: [
          { x: 0, y: 0, z: 0 },
          { x: 10, y: 0, z: 0 },
          { x: 10, y: 10, z: 0 },
        ],
      }),
    ],
  })
  await button(page, 'Guide').click()
  await choose(page, 'Tangent at point')
  const accept = button(page, 'Accept')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('sharp corners')
  await page.getByLabel('Fraction', { exact: true }).fill('0.75')
  await page.getByLabel('Length', { exact: true }).fill('6')
  await button(page, 'Reverse direction').click()
  await accept.click()
  await page.reload()
  expect((await saved(page)).features[1]).toMatchObject({
    datum: 61,
    reference: 1,
    length: 6,
    reverse: true,
    edge_fraction: 0.75,
  })
  const dxf = await exportGuide(page, 'Tangent at point 1')
  expect(dxf).toContain('\nLINE\n')
  expect(dxf).toContain('\n21\n-1.0\n')
})
test('a tangent locked to a path point follows its station after reopening', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Station rail',
    features: [
      feature({
        name: 'Lead',
        datum: 39,
        rail: [
          { x: 0, y: 0, z: 0 },
          { x: 20, y: 0, z: 0 },
        ],
      }),
      feature({ name: 'Station', datum: 35, reference: 1, edge_fraction: 0.25 }),
    ],
  })
  await button(page, 'Station').click()
  await choose(page, 'Tangent at point')
  await expect(page.getByLabel('Path point')).toHaveValue('2')
  await expect(page.getByLabel('Fraction', { exact: true })).toHaveCount(0)
  await button(page, 'Accept').click()
  expect(await exportGuide(page, 'Tangent at point 1')).toContain('\n10\n5.0\n')
  await page.reload()
  await button(page, 'Station').dblclick()
  await page.getByLabel('Fraction', { exact: true }).fill('0.8')
  await button(page, 'Accept').click()
  expect(await exportGuide(page, 'Tangent at point 1')).toContain('\n10\n16.0\n')
})
