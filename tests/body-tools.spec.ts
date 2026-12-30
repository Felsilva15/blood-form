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

test('Align body uses existing references and inspector, guards repeated frames, then rebuilds after reload', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Upright guide',
    features: [
      feature({ name: 'Plate', width: 30, length: 16, depth: 8 }),
      feature({ name: 'Mid thickness', datum: 1, z: 4 }),
      feature({ name: 'Rear station', datum: 1, support: 1, z: 5 }),
    ],
  })
  await button(page, 'Rear station').click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Align body')
  await button(page, 'Align body').click()
  const source = page.getByRole('combobox', { name: 'From frame' })
  const target = page.getByRole('combobox', { name: 'To frame' })
  await expect(target).toHaveValue('3')
  await source.selectOption('3')
  await expect(button(page, 'Accept')).toBeDisabled()
  await source.selectOption('2')
  await number(page, 'Twist').fill('30')
  await number(page, 'Target Z').fill('4')
  await button(page, 'Accept').click()
  const row = async () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features.at(-1))
  expect(await row()).toMatchObject({ transform: 4, reference: 2, reference_b: 3, angle: 30, z: 4 })
  await page.reload()
  await button(page, 'Align body 1').dblclick()
  await expect(source).toHaveValue('2')
  await target.selectOption('-2')
  await button(page, 'Accept').click()
  expect(await row()).toMatchObject({ transform: 4, reference: 2, reference_b: 0, support_b: 2 })
  await page.keyboard.press('Control+z')
  expect(await row()).toMatchObject({ reference_b: 3, support_b: 0 })
})
