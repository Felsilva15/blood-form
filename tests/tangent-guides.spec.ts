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

test('extend either end of an open line, correct collinearity and reuse the result', async ({ page }) => {
  const accept = button(page, 'Accept')
  await choose(page, 'Open line')
  await accept.click()
  await button(page, 'Open line 1').click()
  await choose(page, 'Tangent arc')
  await expect(page.getByLabel('Guide curve')).toHaveValue('1')
  await expect(page.getByLabel('End point', { exact: true })).toHaveValue('0')
  const left = page.getByLabel('Left offset', { exact: true })
  await left.fill('0')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('tangent line')
  await left.fill('-10')
  await page.getByLabel('Along tangent').fill('10')
  await button(page, 'From start').click()
  await accept.click()
  await page.reload()
  expect((await saved(page)).features[1]).toMatchObject({
    datum: 58,
    reference: 1,
    reverse: true,
    rail: [{ x: 10, y: -10, z: 0 }],
  })
  const dxf = await exportGuide(page, 'Tangent arc 1')
  expect(dxf).toContain('\nARC\n')
  expect(dxf).toContain('\n40\n10.0\n')
  await choose(page, 'Offset curve')
  await page.getByLabel('Distance', { exact: true }).fill('2')
  await accept.click()
  expect(await exportGuide(page, 'Offset curve 1')).toContain('\n40\n12.0\n')
  await button(page, 'Tangent arc 1').dblclick()
  await left.fill('10')
  await accept.click()
  expect(await exportGuide(page, 'Offset curve 1')).toContain('\n40\n8.0\n')
})

test('point and guide picks create a linked endpoint and the inspector can relink it or use distances', async ({
  page,
}) => {
  await openProject(page, {
    ...empty(),
    name: 'Planar tangent',
    features: [
      feature({
        name: 'Lead',
        datum: 39,
        rail: [
          { x: -10, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
        ],
      }),
      feature({ name: 'First point', datum: 3, x: 12, y: 12 }),
      feature({ name: 'Alternate', datum: 3, x: 18, y: 18 }),
      feature({ name: 'Off plane', datum: 3, x: 10, y: 20, z: 3 }),
    ],
  })
  const accept = button(page, 'Accept')
  await button(page, 'Lead').click()
  await button(page, 'First point').click({ modifiers: ['ControlOrMeta'] })
  await choose(page, 'Tangent arc')
  const target = page.getByLabel('End point', { exact: true })
  await expect(target).toHaveValue('2')
  await expect(page.getByLabel('Along tangent')).toHaveCount(0)
  await target.selectOption('4')
  await expect(accept).toBeDisabled()
  await target.selectOption('3')
  await accept.click()
  expect((await saved(page)).features[4]).toMatchObject({ datum: 58, reference: 1, reference_b: 3, rail: [] })
  expect(await exportGuide(page, 'Tangent arc 1')).toContain('\n40\n18.0\n')
  await page.reload()
  await button(page, 'Tangent arc 1').dblclick()
  await target.selectOption('0')
  await expect(page.getByLabel('Along tangent')).toHaveValue('20.0')
  await accept.click()
  expect((await saved(page)).features[4]).toMatchObject({ reference_b: 0, rail: [{ x: 20, y: 20 }] })
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page)).features[4]).toMatchObject({ reference_b: 3, rail: [] })
})

test('a trimmed arc disallows the wrong tangent branch and an interior point', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Contacts',
    features: [
      feature({
        name: 'Upper arc',
        datum: 40,
        rail: [
          { x: 6, y: 0, z: 0 },
          { x: 0, y: 6, z: 0 },
          { x: -6, y: 0, z: 0 },
        ],
      }),
      feature({ name: 'Post', datum: 3, x: 10 }),
      feature({ name: 'Center', datum: 3 }),
    ],
  })
  const accept = button(page, 'Accept')
  await button(page, 'Upper arc').click()
  await choose(page, 'Tangent line')
  const target = page.getByLabel('Exterior point')
  await target.selectOption('2')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('outside the arc')
  await button(page, 'Other tangent').click()
  await expect(accept).toBeEnabled()
  await target.selectOption('3')
  await expect(accept).toBeDisabled()
  await target.selectOption('2')
  await accept.click()
  await page.reload()
  expect((await saved(page)).features[3]).toMatchObject({
    datum: 59,
    reference: 1,
    reference_b: 2,
    reverse: true,
  })
  expect(await exportGuide(page, 'Tangent line 1')).toContain('\nLINE\n')
  await choose(page, 'Tangent arc')
  await expect(page.getByLabel('Guide curve')).toHaveValue('4')
  await accept.click()
  expect((await saved(page)).features[4]).toMatchObject({ datum: 58, reference: 4 })
})

test('either tangent to a circle can be picked and extruded as a surface guide', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Tangent stays',
    features: [
      feature({ name: 'Pitch circle', sketch: true, shape: 1, width: 36 }),
      feature({ name: 'Post', datum: 3, x: 30 }),
    ],
  })
  await button(page, 'Post').click()
  await button(page, 'Pitch circle').click({ modifiers: ['ControlOrMeta'] })
  await choose(page, 'Tangent line')
  await expect(page.getByLabel('Exterior point')).toHaveValue('2')
  await button(page, 'Other tangent').click()
  await button(page, 'Accept').click()
  expect((await saved(page)).features[2]).toMatchObject({
    datum: 59,
    reference: 1,
    reference_b: 2,
    reverse: true,
  })
  const dxf = await exportGuide(page, 'Tangent line 1')
  const contact = dxf.match(/\n10\n([^\n]+)\n20\n([^\n]+)/)!
  expect(Number(contact[1])).toBeCloseTo(10.8, 6)
  expect(Number(contact[2])).toBeCloseTo(14.4, 6)
  await choose(page, 'Surface extrude')
  await page.getByLabel('Direction X').fill('0')
  await page.getByLabel('Direction Z').fill('1')
  await button(page, 'Accept').click()
  await page.reload()
  expect((await saved(page)).features[3]).toMatchObject({ datum: 27, profiles: [3] })
})
