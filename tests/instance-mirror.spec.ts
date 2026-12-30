import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, type Instance } from '../src/project.ts'
import { openProject } from './open-project.ts'

const saved = (page: Page): Promise<Instance[]> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).instances)

test('an instance mirror previews, edits, restores, changes source and detaches as a rigid pose', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
  await openProject(page, {
    ...empty(),
    name: 'Linked mirrors',
    start_in_assembly: true,
    features: [feature({ width: 8, length: 4, depth: 2 })],
    instances: [
      { x: 100, y: 10, z: 2, angle: 90, fixed: true },
      { x: 20, y: 5, z: 3, angle: 15, parent: 1, mate: 1, spin: 30 },
    ],
  })
  await page.locator('#tree .row').last().click()
  async function mirror() {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill('Mirror instance')
    await button('Mirror instance').click()
    await expect(select('Mirror source')).toHaveValue('2')
  }
  await mirror()
  await field('Plane offset').fill('4')
  await page.keyboard.press('Escape')
  expect(await saved(page)).toHaveLength(2)
  await page.locator('#tree .row').last().click()
  await mirror()
  await field('Plane offset').fill('10001')
  await expect(button('Accept')).toBeDisabled()
  await field('Plane offset').fill('-2')
  await select('Mirror plane').selectOption('2')
  await select('Orientation').selectOption('0')
  await button('Accept').click()
  expect((await saved(page))[2]).toMatchObject({
    mate: 9,
    parent: 2,
    mirror_axis: 2,
    mirror_offset: -2,
    mirror_heading: 0,
  })
  await page.reload()
  await button('Mirror · 3 to 2').click()
  await expect(field('Plane offset')).toHaveValue('-2.00')
  await expect(select('Orientation')).toHaveValue('0')
  await select('Mirror plane').selectOption('3')
  await expect(select('Orientation')).toHaveCount(0)
  await select('Mirror plane').selectOption('2')
  await select('Orientation').selectOption('1')
  await select('Mirror source').selectOption('1')
  await button('Accept').click()
  await button('Mirror · 3 to 1').click()
  await select('Mirror source').selectOption('0')
  await expect(field('X offset')).toHaveValue('100.00')
  await expect(field('Y offset')).toHaveValue('-14.00')
  await expect(field('Rotation Z')).toHaveValue('-90.00')
  await button('Accept').click()
  const detached = (await saved(page))[2]
  expect(detached).not.toHaveProperty('mirror_axis')
  expect(detached).not.toHaveProperty('mate')
  expect(detached).toMatchObject({ x: 100, y: -14, z: 2, angle: -90 })
  await page.locator('header [data-act=undo]').click()
  await expect(button('Mirror · 3 to 1')).toBeVisible()
})
