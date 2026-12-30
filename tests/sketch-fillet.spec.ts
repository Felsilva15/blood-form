import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('a sketch fillet selects a source vertex, checks the radius and survives extrusion, reload, DXF and undo', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Inside corner',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Gusset',
        sketch: true,
        shape: 4,
        width: 30,
        length: 20,
        path: [
          { x: 0, y: 0 },
          { x: 30, y: 0 },
          { x: 30, y: 8 },
          { x: 12, y: 8 },
          { x: 12, y: 20 },
          { x: 0, y: 20 },
        ],
      }),
    ],
  })
  await button('Gusset').click()
  await button('Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('sketch fillet')
  await button('Sketch fillet').click()
  const corner = page.getByLabel('Corner', { exact: true })
  const radius = page.getByRole('spinbutton', { name: 'Corner radius', exact: true })
  const accept = button('Accept')
  await expect(corner).toHaveValue('1')
  await corner.selectOption('4')
  await radius.fill('12')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('sketch fillet')
  await radius.fill('4')
  await expect(accept).toBeEnabled()
  await expect
    .poll(
      async () => (await page.locator('[data-region="1"]').getAttribute('points'))?.trim().split(' ').length,
    )
    .toBe(38)
  await accept.click()
  await button('Extrude').click()
  await page.locator('[data-key=depth]').fill('5')
  await accept.click()
  await expect(page.locator('#details')).toContainText('1.94 cm³')
  await page.reload()
  await button('Sketch fillet 1').click({ button: 'right' })
  const download = page.waitForEvent('download')
  await page.locator('#menu').getByRole('button', { name: 'Export DXF' }).click()
  const text = await readFile(await (await download).path(), 'utf8')
  expect(text).toContain('90\n7\n70\n1')
  expect(Number(text.match(/\n42\n([^\n]+)/)?.[1])).toBeCloseTo(1 - Math.SQRT2, 9)
  await button('Sketch fillet 1').dblclick()
  await expect(corner).toHaveValue('4')
  await expect(radius).toHaveValue('4.00')
  await corner.selectOption('2')
  await radius.fill('5')
  await accept.click()
  await expect(page.locator('#details')).toContainText('1.89 cm³')
  expect((await saved())[1]).toMatchObject({ reference: 1, guide_edge: 2, radius: 5, sketch_op: 9, path: [] })
  await page.locator('header [data-act=undo]').click()
  expect((await saved())[1]).toMatchObject({ reference: 1, guide_edge: 4, radius: 4, sketch_op: 9, path: [] })
  await expect(page.locator('#details')).toContainText('1.94 cm³')
})
