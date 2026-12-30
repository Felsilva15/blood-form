import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
const arcLoop = (page: Page) => page.locator('[data-region="1"]')
test('three-point arc previews signed height, rejects collapse and survives extrusion, DXF and undo', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Nose stop',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Contour',
        shape: 4,
        sketch: true,
        width: 20,
        length: 10,
        path: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 10 },
          { x: 0, y: 10 },
        ],
      }),
    ],
  })
  await button(page, 'Contour').click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Three-point arc')
  await button(page, 'Three-point arc').click()
  const accept = button(page, 'Accept')
  const edge = page.getByLabel('Arc edge', { exact: true })
  const height = page.getByRole('spinbutton', { name: 'Arc height', exact: true })
  await expect(edge).toHaveValue('1')
  await edge.selectOption('4')
  await height.fill('-6')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('arc height')
  await edge.selectOption('1')
  await height.fill('-10')
  await expect(accept).toBeEnabled()
  await expect(arcLoop(page)).toHaveCount(1)
  await expect
    .poll(async () => (await arcLoop(page).getAttribute('points'))?.trim().split(' ').length)
    .toBe(67)
  const curve = await arcLoop(page).getAttribute('points')
  await height.fill('10')
  await expect(accept).toBeDisabled()
  await expect(arcLoop(page)).toHaveAttribute('points', curve!)
  await height.fill('-10')
  await accept.click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('4')
  await accept.click()
  const initial = await page.locator('#details').innerText()
  await page.reload()
  await button(page, 'Three-point arc 1').click({ button: 'right' })
  const download = page.waitForEvent('download')
  await page.locator('#menu').getByRole('button', { name: 'Export DXF' }).click()
  const file = await readFile(await (await download).path(), 'utf8')
  expect(file).toContain('90\n4\n70\n1\n')
  expect(Number(file.match(/\n42\n([^\n]+)/)?.[1])).toBeCloseTo(1, 10)
  await button(page, 'Three-point arc 1').dblclick()
  await expect(height).toHaveValue('-10.00')
  await edge.selectOption('4')
  await height.fill('2')
  await accept.click()
  await expect.poll(() => page.locator('#details').innerText()).not.toBe(initial)
  expect((await saved(page))[1]).toMatchObject({
    sketch_op: 5,
    guide_edge: 4,
    arc_height: 2,
    reference: 1,
    path: [],
  })
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page))[1]).toMatchObject({
    sketch_op: 5,
    guide_edge: 1,
    arc_height: -10,
    reference: 1,
    path: [],
  })
  expect(await page.locator('#details').innerText()).toBe(initial)
})

test('add two semicircles on different chord edges and extrude the last sketch', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Two ends',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Chords',
        shape: 4,
        sketch: true,
        width: 24,
        length: 12,
        path: [
          { x: -12, y: -6 },
          { x: 12, y: -6 },
          { x: 12, y: 6 },
          { x: -12, y: 6 },
        ],
      }),
    ],
  })
  for (const [row, edge] of [
    ['Chords', '2'],
    ['Three-point arc 1', '4'],
  ]) {
    await button(page, row).click()
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill('Three-point arc')
    await button(page, 'Three-point arc').click()
    const select = page.getByLabel('Arc edge', { exact: true })
    if (edge === '4') {
      await expect(select.locator('option')).toHaveCount(3)
      await expect(select.locator('option[value="2"]')).toHaveCount(0)
      await expect(page.locator('g.dim text')).toHaveCount(4)
    }
    await select.selectOption(edge)
    await page.getByRole('spinbutton', { name: 'Arc height', exact: true }).fill('-6')
    await button(page, 'Accept').click()
  }
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('5')
  await button(page, 'Accept').click()
  await expect(page.locator('#details')).toContainText('2.01 cm³')
  await page.reload()
  expect((await saved(page))[3].profile).toBe(3)
  await button(page, 'Three-point arc 2').click({ button: 'right' })
  const download = page.waitForEvent('download')
  await page.locator('#menu').getByRole('button', { name: 'Export DXF' }).click()
  const dxf = await readFile(await (await download).path(), 'utf8')
  expect([...dxf.matchAll(/\n42\n([^\n]+)/g)].map((m) => Number(m[1])).filter(Boolean)).toEqual([1, 1])
})
