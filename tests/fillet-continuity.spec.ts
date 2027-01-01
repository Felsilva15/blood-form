import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { feature, readProject } from '../src/project.ts'
import { pickPoint } from './fixture-picks.ts'
import { extrusion } from './fixtures.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
const continuity = (page: Page) => page.getByRole('combobox', { name: 'Continuity', exact: true })

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

test('fillet continuity updates the preview and survives a new edge, reload and cancelled edit', async ({
  page,
}) => {
  await openProject(page, extrusion())
  const order = continuity(page)
  const radius = page.getByRole('spinbutton', { name: 'Radius', exact: true })
  const details = page.locator('#details')
  await button(page, 'Fillet').click()
  await expect(order).toHaveValue('1')
  await order.selectOption({ label: 'G2 Curvature' })
  await page.mouse.click(...(await pickPoint(page, 'top3', true)))
  await expect(order).toHaveValue('2')
  await radius.fill('8')
  const g2 = await details.innerText()
  await order.selectOption({ label: 'G3 Curvature rate' })
  await expect.poll(() => details.innerText()).not.toEqual(g2)
  await button(page, 'Change edge').click()
  await expect(order).toHaveValue('3')
  await page.mouse.click(...(await pickPoint(page, 'vertical4', true)))
  await expect(order).toHaveValue('3')
  await expect(radius).toHaveValue('8.00')
  await expect(page.locator('#guides .handle[data-dimension="radius"] text')).toContainText('8 mm')
  expect((await saved(page)).features).toHaveLength(2)
  await button(page, 'Accept').click()
  const accepted = await saved(page)
  expect(accepted.features[2]).toMatchObject({ dress: 1, edge: 204, radius: 8, fillet_continuity: 3 })
  await page.reload()
  await button(page, 'Fillet 1').dblclick()
  await expect(order).toHaveValue('3')
  const g3 = await details.innerText()
  await order.selectOption({ label: 'G1 Tangent' })
  await expect.poll(() => details.innerText()).not.toEqual(g3)
  await page.keyboard.press('Escape')
  await expect(order).toHaveCount(0)
  await expect.poll(() => details.innerText()).toEqual(g3)
  expect(await saved(page)).toEqual(accepted)
})

test('legacy fillets start at G1 and a G2 edit round-trips through a project file', async ({ page }) => {
  const doc = extrusion()
  doc.features.push(feature({ name: 'Legacy fillet', dress: 1, reference: 2, edge: 3, radius: 6 }))
  await openProject(page, doc)
  await button(page, 'Legacy fillet').dblclick()
  const order = continuity(page)
  await expect(order).toHaveValue('1')
  await expect(page.locator('#details')).toContainText('161.94 cm³')
  const radius = page.getByRole('spinbutton', { name: 'Radius', exact: true })
  await radius.clear()
  await order.selectOption('2')
  await expect(button(page, 'Accept')).toBeDisabled()
  await radius.fill('6')
  await button(page, 'Accept').click()
  const edited = readProject(JSON.stringify(await saved(page)))
  expect(edited.features[2].fillet_continuity).toBe(2)
  await openProject(page, { ...edited, name: 'Reopened fillet' })
  await button(page, 'Legacy fillet').dblclick()
  await expect(order).toHaveValue('2')
  await page.keyboard.press('Escape')
  await button(page, 'Chamfer').click()
  await expect(page.locator('#properties')).toContainText('Select an edge')
  await expect(order).toHaveCount(0)
})
