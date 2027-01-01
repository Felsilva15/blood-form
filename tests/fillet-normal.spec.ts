import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { feature } from '../src/project.ts'
import { extrusion } from './fixtures.ts'
import { openProject } from './open-project.ts'

test('the radius arrow follows the projected fillet normal as the view and radius change', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const doc = extrusion(60, 60)
  doc.features.push(feature({ name: 'Round corner', dress: 1, reference: 2, edge: 204, radius: 17 }))
  await openProject(page, doc)
  await page.getByRole('button', { name: 'Round corner', exact: true }).dblclick()
  const guides = page.locator('#guides')
  const check = async (radius: number, order = 1) => {
    await expect(guides.locator('.handle text')).toHaveText(radius + ' mm')
    // The lower tip of edge 204 is (30, -30, 0). Its vector from world zero
    // projects parallel to the normal at the diagonal of all three sections.
    const inset = (radius * (1 - 2 ** (-1 / (order + 1)))) / 30
    const { alignment, error } = await guides.evaluate((svg, setback) => {
      const edge = svg.querySelector<SVGPathElement>('.reference-edge')!.getBoundingClientRect()
      const origin = svg.querySelector<SVGCircleElement>('.world-origin .zero')!.getScreenCTM()!
      const base = svg.querySelector<SVGCircleElement>('.handle circle')!.getScreenCTM()!
      const shaft = svg.querySelector<SVGPathElement>('.handle path')!.getScreenCTM()!
      const x = edge.left + edge.width / 2
      const y = edge.bottom
      const dx = x - origin.e
      const dy = y - origin.f
      return {
        alignment: (shaft.a * dx + shaft.b * dy) / (Math.hypot(dx, dy) * Math.hypot(shaft.a, shaft.b)),
        error: Math.hypot(base.e - x + dx * setback, base.f - (y - edge.height / 2) + dy * setback),
      }
    }, inset)
    expect(alignment).toBeGreaterThan(Math.cos(Math.PI / 180))
    expect(error).toBeLessThan(1)
  }
  await expect(page.locator('#view-name')).toHaveText('Isometric')
  await check(17)
  await page.mouse.move(750, 380)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(820, 406, { steps: 6 })
  await page.mouse.up({ button: 'right' })
  await expect(page.locator('#view-name')).toHaveText('Custom')
  await check(17)
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  await check(17)
  await page.getByRole('spinbutton', { name: 'Radius', exact: true }).fill('8')
  await check(8)
  for (const order of [2, 3, 1]) {
    await page.getByRole('combobox', { name: 'Continuity' }).selectOption(String(order))
    await check(8, order)
  }
})
