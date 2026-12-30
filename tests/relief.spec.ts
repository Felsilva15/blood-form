import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { empty, feature } from '../src/project.ts'
import { extrusion } from './fixtures.ts'
import { pickPoint } from './fixture-picks.ts'

for (const name of ['Emboss', 'Deboss']) {
  test(name + ' joins selected face sketches, previews relief and reopens after reload', async ({ page }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
    async function search() {
      await button('Search commands').click()
      await page.getByPlaceholder('Search tools…').fill(name)
      await button(name).click()
    }
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    await openProject(page, {
      ...empty(),
      features: [
        feature({ name: 'Plate', width: 60, length: 32, depth: 6 }),
        feature({ name: 'Dash', sketch: true, reference: 1, face: 1, width: 10, length: 4, x: -8 }),
        feature({ name: 'Bar', sketch: true, reference: 1, face: 1, width: 4, length: 14, x: 6 }),
      ],
    })
    await button('Plate').click()
    await search()
    await expect(page.locator('#toast')).toContainText('same planar face')
    await button('Dash').click()
    await button('Bar').click({ modifiers: ['Control'] })
    await search()
    await expect(page.locator('#properties')).toContainText('Dash')
    await expect(page.locator('#properties')).toContainText('Bar')
    const value = field(name === 'Emboss' ? 'Height' : 'Depth')
    await value.fill(name === 'Emboss' ? '0' : '6')
    await expect(button('Accept')).toBeDisabled()
    await value.fill('2')
    await button('Accept').click()
    await expect(page.locator('#tree .row').last()).toContainText(name + ' 1')
    await page.reload()
    await page.locator('#tree .row').last().dblclick()
    expect(Number(await value.inputValue())).toBe(2)
    await expect(page.locator('#properties')).toContainText('Dash')
    await expect(page.locator('#properties')).toContainText('Bar')
    await page.keyboard.press('Escape')
    await expect(page.locator('#tree .row')).toHaveCount(4)
  })
}

test('a just-finished face sketch is immediately eligible and later edits rebuild the mark', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await button('Sketch').click()
  await button('Center rectangle').click()
  await expect(page.locator('.face-center')).toBeVisible()
  // Redraws replace the SVG node. Resolve and measure in the same browser task.
  const { x, y } = await page.evaluate(() => {
    const box = document.querySelector('.face-center')!.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })
  await page.mouse.click(x, y)
  await page.mouse.click(x + 80, y + 46)
  await field('Width').fill('20')
  await field('Length').fill('10')
  await button('Accept').click()
  await button('Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Emboss')
  await button('Emboss').click()
  await field('Height').fill('2')
  await button('Accept').click()
  await expect(page.locator('#details')).toContainText('162.96 cm³')
  await button('Sketch 2').dblclick()
  await field('Width').fill('12')
  await button('Accept').click()
  await expect(page.locator('#details')).toContainText('162.8 cm³')
})

test('a linked spline stays editable after raising it on its source face', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    features: [
      feature({ name: 'Plate', width: 60, length: 32, depth: 6 }),
      feature({
        name: 'Blank',
        sketch: true,
        reference: 1,
        face: 1,
        shape: 4,
        width: 10,
        length: 4,
        path: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 4 },
          { x: 0, y: 4 },
        ],
      }),
    ],
  })
  await button('Blank').click()
  await button('Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('spline')
  await button('Bézier spline').click()
  await button('Accept').click()
  await button('Bézier spline 1').click()
  await button('Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Emboss')
  await button('Emboss').click()
  await page.getByRole('spinbutton', { name: 'Height', exact: true }).fill('2')
  await button('Accept').click()
  await expect(page.locator('#details')).toContainText('11.64 cm³')
  await page.reload()
  await button('Bézier spline 1').dblclick()
  await page.getByRole('spinbutton', { name: 'Start handle', exact: true }).fill('-6')
  await button('Accept').click()
  await expect(page.locator('#details')).toContainText('11.66 cm³')
})
