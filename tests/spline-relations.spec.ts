import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('spline slopes and tangent lines rebuild through edits, rejection, reload and undo offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const search = async (text: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(text)
    await page.getByLabel('Search tools').press('Enter')
  }
  const slope = async (end: string, value: string) => {
    await search('Spline ' + end + ' slope')
    await page.getByLabel('Slope in degrees').fill(value)
    await button('Apply').click()
  }
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features[1])
  await openProject(page, {
    ...empty(),
    name: 'Casting',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Layout',
        sketch: true,
        shape: 4,
        width: 30,
        length: 8,
        path: [
          { x: 0, y: 0 },
          { x: 18, y: 0 },
          { x: 24, y: 8 },
          { x: -6, y: 8 },
        ],
        constraints: [
          { kind: 5, a: 0 },
          { kind: 5, a: 1 },
          { kind: 1, a: 2, b: 3 },
          { kind: 11, a: 1, b: 2, value: 8 },
        ],
      }),
    ],
  })
  await button('Layout').click()
  await search('Bézier spline')
  await search('Tangent at start')
  await search('Tangent at end')
  await expect(page.locator('#properties')).toContainText('Tangent to line')
  await slope('start', '-45')
  await slope('end', '45')
  await search('degrees of freedom')
  await expect(page.locator('dialog')).toContainText('Independent equations10 / 10')
  await button('Done').click()
  await button('Accept').click()
  await button('Extrude').click()
  await page.locator('[data-key=depth]').fill('3')
  await button('Accept').click()
  const volume = await page.locator('#details').innerText()
  await page.reload()
  await button('Bézier spline 1').dblclick()
  await expect(page.locator('[data-key=slope_start]')).toHaveValue('-45.00')
  const end = page.locator('[data-key=slope_end]')
  await end.fill('90')
  await expect(button('Accept')).toBeDisabled()
  await end.fill('60')
  await expect(button('Accept')).toBeEnabled()
  await slope('start', '')
  await search('Remove tangent at start')
  await expect(page.locator('[data-key=spline_start]')).toBeVisible()
  await button('Accept').click()
  await expect.poll(() => page.locator('#details').innerText()).not.toBe(volume)
  expect(await saved()).toMatchObject({ slope_end: 60, spline_tangent: 2 })
  expect(await saved()).not.toHaveProperty('slope_start')
  await page.locator('header [data-act=undo]').click()
  expect(await saved()).toMatchObject({ slope_start: -45, slope_end: 45, spline_tangent: 3 })
})
