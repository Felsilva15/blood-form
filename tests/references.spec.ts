import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('spinbutton', { name, exact: true })
const saved = (p: Page): Promise<Project> =>
  p.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(p: Page, name: string) {
  await p.locator('#find').click()
  await p.getByLabel('Search tools').fill(name)
  await button(p, name).click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('draw on a construction frame and extrude after finishing the sketch', async ({ page }) => {
  await choose(page, 'Construction point')
  await field(page, 'Origin X').fill('8')
  await button(page, 'Accept').click()
  await expect(page.locator('.datum.construction circle')).toHaveCount(1)
  await choose(page, 'Construction axis')
  await field(page, 'Direction Z').fill('0')
  await expect(button(page, 'Accept')).toBeDisabled()
  await field(page, 'Direction X').fill('1')
  await button(page, 'Accept').click()
  await choose(page, 'Coordinate system')
  await field(page, 'Roll').fill('30')
  await button(page, 'Accept').click()
  await expect(page.locator('.datum.construction').last().locator('path')).toHaveCount(3)
  await button(page, 'Sketch').click()
  await expect(page.locator('#properties')).toContainText('Coordinate system 1')
  await button(page, 'Rectangle').click()
  await page.mouse.click(620, 350)
  await page.mouse.click(950, 525)
  await button(page, 'Accept').click()
  await button(page, 'Extrude').click()
  await expect(field(page, 'Depth')).toBeVisible()
  await button(page, 'Accept').click()
  const doc = await saved(page)
  expect(doc.features).toMatchObject([
    { datum: 3, x: 8 },
    { datum: 4, reference: 1, dir_x: 1, dir_z: 0 },
    { datum: 5, reference: 2, angle: 30 },
    { sketch: true, reference: 3 },
    { profile: 4 },
  ])
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(5)
  await button(page, 'Coordinate system 1').dblclick()
  await expect(field(page, 'Roll')).toHaveValue('30.00')
})

test('repair a collinear three-point plane then link it to a mirror', async ({ page }) => {
  const points = [0, 10, 20, 30].map((x, i) =>
    feature({ datum: 3, name: 'Anchor ' + i, x, y: i === 0 ? 6 : 0 }),
  )
  await openProject(page, { ...empty(), name: 'Supports', features: [feature({ name: 'Blank' }), ...points] })
  await choose(page, 'Three-point plane')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('XY plane point').selectOption('2')
  await button(page, 'Accept').click()
  await choose(page, 'Mirror body')
  await page.getByLabel('Mirror plane', { exact: true }).selectOption('6')
  await button(page, 'Accept').click()
  const doc = await saved(page)
  expect(doc.features.slice(-2)).toMatchObject([
    { datum: 6, reference: 3, reference_b: 4, reference_c: 2 },
    { transform: 2, reference: 6 },
  ])
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(7)
  await expect(page.locator('.row.failed')).toHaveCount(0)
})

test('planar faces and edge positions create persistent sketch references', async ({ page }) => {
  await page.getByRole('tab', { name: 'Insert' }).click()
  await button(page, 'Block').click()
  await button(page, 'Accept').click()
  await page.getByRole('tab', { name: 'Model' }).click()
  await page.locator('#cube [data-view=Right]').click()
  await expect(page.locator('#view-name')).toHaveText('Right')
  const work = (await page.locator('#work').boundingBox())!
  await page.mouse.click(work.x + work.width / 2 + 30, work.y + work.height / 2 + 20)
  await choose(page, 'Construction axis')
  await expect(page.locator('#properties')).toContainText('Side face')
  await button(page, 'Accept').click()
  expect((await saved(page)).features[1].face).toBeGreaterThan(10)
  await choose(page, 'Axis through edge')
  await expect(button(page, 'Accept')).toBeDisabled()
  await expect(page.locator('#properties')).toContainText('Select a straight edge')
  await button(page, 'Cancel (Esc)').click()
  await choose(page, 'Point along edge')
  await expect(field(page, 'Fraction')).toHaveValue('0.5')
  await button(page, 'Cancel (Esc)').click()
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(2)
})

test('plane selectors recover from parallel references and preserve dependency links', async ({ page }) => {
  await choose(page, 'Axis through two planes')
  await page.getByLabel('Second plane', { exact: true }).selectOption('0')
  await expect(button(page, 'Accept')).toBeDisabled()
  await page.getByLabel('First plane', { exact: true }).selectOption('-2')
  await button(page, 'Accept').click()
  await choose(page, 'Point through three planes')
  await button(page, 'Accept').click()
  await choose(page, 'Plane normal to axis at point')
  await button(page, 'Accept').click()
  const doc = await saved(page)
  expect(doc.features).toMatchObject([
    { datum: 8, support: 2, support_b: 0 },
    { datum: 9, support_b: 1, support_c: 2 },
    { datum: 12, reference: 1, reference_b: 2 },
  ])
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(3)
})

test('tangent planes retain the input azimuth across reload', async ({ page }) => {
  await openProject(page, {
    ...empty(),
    name: 'Bearing',
    features: [feature({ shape: 1, width: 20, depth: 30, name: 'Sleeve' })],
  })
  await choose(page, 'Tangent plane')
  await field(page, 'Azimuth').fill('45')
  await button(page, 'Accept').click()
  await page.reload()
  await button(page, 'Tangent plane 1').dblclick()
  await expect(field(page, 'Azimuth')).toHaveValue('45.00')
})
