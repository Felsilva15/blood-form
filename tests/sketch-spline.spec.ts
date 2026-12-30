import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
test('Bézier spline previews handle edits and preserves exact DXF, history and undo offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Cam shoe',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Blank',
        shape: 4,
        sketch: true,
        width: 24,
        length: 10,
        path: [
          { x: 0, y: 0 },
          { x: 24, y: 0 },
          { x: 24, y: 10 },
          { x: 0, y: 10 },
        ],
      }),
    ],
  })
  await button(page, 'Blank').click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('spline')
  await button(page, 'Bézier spline').click()
  const accept = button(page, 'Accept')
  const edge = page.getByLabel('Spline edge', { exact: true })
  const start = page.getByRole('spinbutton', { name: 'Start handle', exact: true })
  const end = page.getByRole('spinbutton', { name: 'End handle', exact: true })
  const curve = page.locator('[data-region="1"]')
  await expect(edge).toHaveValue('1')
  await start.fill('-8')
  await end.fill('-4')
  await expect(accept).toBeEnabled()
  await expect.poll(async () => (await curve.getAttribute('points'))?.trim().split(' ').length).toBe(51)
  await start.fill('0')
  await end.fill('0')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('spline offset')
  await start.fill('-8')
  await end.fill('-4')
  await accept.click()
  await button(page, 'Extrude').click()
  await page.locator('[data-key=depth]').fill('4')
  await accept.click()
  const initial = await page.locator('#details').innerText()
  await page.reload()
  await button(page, 'Bézier spline 1').click({ button: 'right' })
  const download = page.waitForEvent('download')
  await page.locator('#menu').getByRole('button', { name: 'Export DXF' }).click()
  const file = await readFile(await (await download).path(), 'utf8')
  expect(file).toContain('0\nSPLINE\n')
  expect(file).toContain('71\n3\n72\n17\n73\n13\n')
  await button(page, 'Bézier spline 1').dblclick()
  await expect(start).toHaveValue('-8.00')
  await expect(end).toHaveValue('-4.00')
  await edge.selectOption('4')
  await start.fill('5')
  await end.fill('-5')
  await accept.click()
  await expect.poll(() => page.locator('#details').innerText()).not.toBe(initial)
  expect((await saved(page))[1]).toMatchObject({
    reference: 1,
    sketch_op: 6,
    guide_edge: 4,
    spline_start: 5,
    spline_end: -5,
    path: [],
  })
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page))[1]).toMatchObject({ guide_edge: 1, spline_start: -8, spline_end: -4, path: [] })
  expect(await page.locator('#details').innerText()).toBe(initial)
})
