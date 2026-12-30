import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).instances[1])

test('the mate inspector previews motion, blocks invalid limits and keeps the pose on detach', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const type = page.getByLabel('Mate type')
  await openProject(page, {
    ...empty(),
    name: 'Joint',
    start_in_assembly: true,
    features: [feature({ width: 20, length: 8, depth: 3 })],
    instances: [
      { x: 0, y: 0, z: 0, angle: 90, fixed: true },
      { x: 30, y: 0, z: 2, angle: 0 },
    ],
  })
  await page.locator('#tree .row').last().click()
  await button('Fastened mate').click()
  await expect(type).toHaveValue('0')
  await type.selectOption({ label: 'Revolute' })
  await expect(field('Travel')).toHaveCount(0)
  await field('Spin').fill('90')
  await field('Max spin').fill('45')
  await expect(page.locator('#error')).toContainText('motion limits')
  await expect(button('Accept')).toBeDisabled()
  expect(await saved(page)).not.toHaveProperty('parent')
  await field('Max spin').fill('90')
  await button('Accept').click()
  expect(await saved(page)).toMatchObject({ parent: 1, mate: 1, spin: 90, spin_max: 90 })
  await page.reload()
  await button('Revolute · 2 to 1').click()
  await expect(field('Max spin')).toHaveValue('90.00')
  await type.selectOption({ label: 'Slider' })
  await expect(field('Spin')).toHaveCount(0)
  await expect(field('Rotation Z')).toHaveValue('0.00')
  await field('Travel').fill('5')
  await type.selectOption({ label: 'Cylindrical' })
  await expect(field('Z offset')).toHaveValue('7.00')
  await field('Spin').fill('20')
  await field('Travel').fill('-2')
  await type.selectOption({ label: 'Screw' })
  await expect(field('Z offset')).toHaveValue('5.00')
  await expect(field('Rotation Z')).toHaveValue('20.00')
  await field('Max spin').fill('720')
  await field('Spin').fill('540')
  await field('Lead / turn').fill('4')
  await button('Accept').click()
  expect(await saved(page)).toMatchObject({ mate: 4, lead: 4, spin: 540, spin_max: 720 })
  expect(await saved(page)).not.toHaveProperty('travel')
  await button('Screw · 2 to 1').click()
  await page.getByLabel('Fasten to').selectOption('0')
  await expect(type).toHaveCount(0)
  await expect(field('Z offset')).toHaveValue('11.00')
  await expect(field('Rotation Z')).toHaveValue('650.00')
  await button('Accept').click()
  const detached = await saved(page)
  expect(detached).toMatchObject({ z: 11, angle: 650 })
  for (const key of ['mate', 'spin', 'lead', 'spin_max']) expect(detached).not.toHaveProperty(key)
  await page.locator('header [data-act=undo]').click()
  await expect(button('Screw · 2 to 1')).toBeVisible()
})

test('planar travel survives reload and changing to pin-slot preserves the moved center', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await openProject(page, {
    ...empty(),
    name: 'Slotted pin',
    start_in_assembly: true,
    features: [feature({ width: 20, length: 8, depth: 3 })],
    instances: [
      { x: 0, y: 0, z: 0, angle: 0, fixed: true },
      { x: 30, y: 0, z: 2, angle: 90, parent: 1 },
    ],
  })
  await button('Fastened · 2 to 1').click()
  await page.getByLabel('Mate type').selectOption({ label: 'Planar' })
  await field('Spin').fill('90')
  await field('X travel').fill('8')
  await field('Y travel').fill('-4')
  await field('Min Y').fill('-4')
  await button('Accept').click()
  expect(await saved(page)).toMatchObject({ mate: 5, spin: 90, travel: 8, cross_travel: -4, cross_min: -4 })
  await page.reload()
  await button('Planar · 2 to 1').click()
  await expect(field('Min Y')).toHaveValue('-4.00')
  await page.getByLabel('Mate type').selectOption({ label: 'Pin-slot' })
  await expect(field('Y travel')).toHaveCount(0)
  await expect(field('X offset')).toHaveValue('34.00')
  expect(Number(await field('Y offset').inputValue())).toBeCloseTo(8)
  await expect(field('Rotation Z')).toHaveValue('180.00')
  await field('X travel').fill('9')
  await field('Spin').fill('35')
  await button('Accept').click()
  expect(await saved(page)).toMatchObject({ mate: 6, spin: 35, travel: 9 })
  expect(await saved(page)).not.toHaveProperty('cross_travel')
  await button('Pin-slot · 2 to 1').click()
  await page.getByLabel('Fasten to').selectOption('0')
  await expect(field('X offset')).toHaveValue('25.00')
  expect(Number(await field('Y offset').inputValue())).toBeCloseTo(8)
  await expect(field('Rotation Z')).toHaveValue('215.00')
})

test('gear and rack links follow driver edits, reject overrun and survive instance renumbering', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const type = page.getByLabel('Mate type')
  const driver = page.getByRole('combobox', { name: 'Driver', exact: true })
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  const remove = async (instance: number) => {
    await button('Part 1 <' + instance + '>').click({ button: 'right' })
    await page.locator('#menu').getByRole('button', { name: 'Delete', exact: true }).click()
  }
  await openProject(page, {
    ...empty(),
    name: 'Transmission',
    start_in_assembly: true,
    features: [feature({ width: 12, length: 8, depth: 3 })],
    instances: [
      { ...origin, fixed: true },
      { ...origin, x: -90 },
      { ...origin, x: 30, parent: 1, mate: 1, spin: 30 },
      { ...origin, x: 60, parent: 1 },
      { ...origin, x: 90, parent: 1 },
    ],
  })
  await button('Fastened · 4 to 1').click()
  await type.selectOption({ label: 'Gear' })
  await expect(driver).toHaveValue('3')
  await expect(field('Driver zero')).toHaveValue('30.00')
  await expect(field('Spin')).toHaveCount(0)
  await field('Gear ratio').fill('-2')
  await button('Accept').click()
  await button('Fastened · 5 to 1').click()
  await type.selectOption({ label: 'Rack' })
  await driver.selectOption('4')
  await expect(field('Driver zero')).toHaveValue('0.00')
  await field('Travel / turn').fill('36')
  await button('Accept').click()
  await button('Revolute · 3 to 1').click()
  await expect(type.locator('option[value="7"]')).toHaveCount(0)
  await type.selectOption({ label: 'Slider' })
  await expect(type).toHaveValue('1')
  await expect(page.locator('#toast')).toContainText('driver')
  await field('Spin').fill('150')
  await expect(button('Accept')).toBeDisabled()
  await field('Spin').fill('90')
  await button('Accept').click()
  await remove(3)
  await expect(page.locator('#toast')).toContainText('Detach dependent mates')
  await remove(2)
  await page.reload()
  await button('Rack · 4 to 1').click()
  await expect(driver).toHaveValue('3')
  await page.getByLabel('Fasten to').selectOption('0')
  await expect(field('X offset')).toHaveValue('78.00')
  await button('Accept').click()
  await button('Gear · 3 to 1').click()
  await expect(driver).toHaveValue('2')
  await page.getByLabel('Fasten to').selectOption('0')
  await expect(field('Rotation Z')).toHaveValue('-120.00')
})
