import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { empty, feature } from '../src/project.ts'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const number = (p: Page, name: string) => p.getByRole('spinbutton', { name, exact: true })
async function setup(p: Page, sketch = false) {
  await p.context().setOffline(true)
  await p.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(p.locator('#loading')).toBeHidden()
  await openProject(p, {
    ...empty(),
    name: 'Custom feature',
    features: [
      feature({ name: 'Source', sketch, x: 10, width: sketch ? 4 : 20, length: sketch ? 2 : 16, depth: 12 }),
    ],
  })
  await button(p, 'Source').click()
  await button(p, 'Solid').click()
}
for (const [name, label, value] of [
  ['Shell', 'Thickness', '2'],
  ['Offset body', 'Offset', '-1'],
  ['Thicken face', 'Thickness', '3'],
  ['Hollow body', 'Thickness', '2'],
  ['Move body', 'Move Z', '8'],
  ['Mirror body', 'Plane point X', '3'],
  ['Scale body', 'Scale factor', '2'],
  ['Round block', 'Radius', '3'],
]) {
  test(name + ' previews and keeps its history after a save', async ({ page }) => {
    await setup(page)
    await page.getByText('Body tools', { exact: true }).click()
    await page.locator('#menu').getByText(name, { exact: true }).click()
    const field = number(page, label)
    await field.fill(value)
    await expect(button(page, 'Accept')).toBeEnabled()
    if (name === 'Shell') await page.getByRole('combobox', { name: 'Opening' }).selectOption('3')
    await button(page, 'Accept').click()
    await page.reload()
    await page.locator('#tree .row').last().dblclick()
    await expect(field).toHaveValue(value + '.00')
  })
}
for (const [name, label, value] of [
  ['Path sweep', 'Station 2 X', '60'],
  ['Multi-section loft', 'Station 2 angle', '45'],
  ['Screw sweep', 'Pitch', '8'],
]) {
  test(name + ' previews a linked section and reloads the station data', async ({ page }) => {
    await setup(page, true)
    await page.locator('#menu').getByText(name, { exact: true }).click()
    const field = number(page, label)
    await field.fill(value)
    if (name !== 'Screw sweep') {
      await button(page, 'Add station').click()
      await expect(number(page, 'Station 3 Z')).toBeVisible()
    }
    await expect(button(page, 'Accept')).toBeEnabled()
    await button(page, 'Accept').click()
    await page.reload()
    await page.locator('#tree .row').last().dblclick()
    await expect(field).toHaveValue(new RegExp('^' + value + '(\\.0*)?$'))
  })
}

test('a profile taller than the initial screw pitch stays open for correction', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    features: [feature({ name: 'Tall sketch', sketch: true, width: 5, length: 36, x: 15 })],
  })
  await button(page, 'Tall sketch').click()
  await button(page, 'Solid').click()
  await page.getByText('Screw sweep', { exact: true }).click()
  await expect(button(page, 'Accept')).toBeDisabled({ timeout: 2500 })
  await number(page, 'Pitch').fill('45')
  await expect(button(page, 'Accept')).toBeEnabled()
  await button(page, 'Accept').click()
  await page.reload()
  await page.locator('#tree .row').last().dblclick()
  await expect(number(page, 'Pitch')).toHaveValue('45.00')
})
