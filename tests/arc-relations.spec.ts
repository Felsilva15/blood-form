import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('arc tangents and driving radius solve in the linked preview, persist and update a solid offline', async ({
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
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
  await openProject(page, {
    ...empty(),
    name: 'Tangent plate',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Layout',
        sketch: true,
        shape: 4,
        width: 20,
        length: 10,
        path: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 10 },
          { x: 0, y: 10 },
        ],
        constraints: [
          { kind: 5, a: 0 },
          { kind: 1, a: 0, b: 1 },
          { kind: 2, a: 1, b: 2 },
          { kind: 1, a: 2, b: 3 },
          { kind: 2, a: 3, b: 0 },
          { kind: 3, a: 1, b: 2, value: 10 },
        ],
      }),
    ],
  })
  await button('Layout').click()
  await search('Three-point arc')
  await page.locator('[data-key=arc_height]').fill('-2')
  await search('Arc radius')
  await page.getByLabel('Radius in mm').fill('12')
  await button('Apply').click()
  await search('Tangent at start')
  await search('Tangent at end')
  await expect(page.locator('#properties')).toContainText('Both ends')
  await search('Degrees of freedom')
  await expect(page.locator('dialog')).toContainText('Independent equations9 / 10')
  await expect(page.locator('dialog')).toContainText('Redundant · #9 Edge 1 · Tangent at end')
  await button('Done').click()
  await button('Accept').click()
  await button('Extrude').click()
  await page.locator('[data-key=depth]').fill('3')
  await button('Accept').click()
  const volume = await page.locator('#details').innerText()
  await page.reload()
  await button('Three-point arc 1').dblclick()
  const radius = page.locator('[data-key=radius]')
  await expect(radius).toHaveValue('12.00')
  await radius.fill('-1')
  await expect(button('Accept')).toBeDisabled()
  await radius.fill('15')
  await expect(button('Accept')).toBeEnabled()
  await search('Remove tangent at end')
  await button('Accept').click()
  await expect.poll(() => page.locator('#details').innerText()).not.toBe(volume)
  expect((await saved())[1]).toMatchObject({ radius: 15, arc_height: -2, arc_tangent: 1, reference: 1 })
  await page.locator('header [data-act=undo]').click()
  expect((await saved())[1]).toMatchObject({ radius: 12, arc_tangent: 3 })
})
