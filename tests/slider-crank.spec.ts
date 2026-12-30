import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Instance } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('slider-crank inspector creates and drives a guided pair, preserves its stops and dissolves atomically', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const search = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const rows = (): Promise<Instance[]> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).instances)
  const download = async (action: () => Promise<void>) => {
    const [file] = await Promise.all([page.waitForEvent('download'), action()])
    return readFile(await file.path(), 'utf8')
  }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const basic = {
    ...empty(),
    name: 'Piston rig',
    start_in_assembly: true,
    features: [feature({ width: 8, length: 4, depth: 2 })],
    instances: [
      { x: 0, y: 0, z: 0, angle: 0, fixed: true },
      { x: 0, y: 0, z: 4, angle: 0, parent: 1, mate: 1 },
    ],
  }
  await openProject(page, basic)
  await expect(page.locator('#tools')).not.toContainText('Slider-crank linkage')
  const add = async () => {
    await button('Part 1 <2>').click()
    await search('Slider-crank linkage')
  }
  await add()
  await expect(field('Rod length')).toHaveValue('41.00')
  await field('Rod length').fill('200')
  await expect(button('Accept')).toBeEnabled()
  await page.keyboard.press('Escape')
  expect(await rows()).toEqual(basic.instances)
  await add()
  await field('Guide offset').fill('41')
  await expect(button('Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('slider-crank')
  await field('Guide offset').fill('-9')
  await field('Guide angle').fill('90')
  await page.getByRole('combobox', { name: 'Linkage branch' }).selectOption('2')
  await button('Accept').click()
  expect((await rows())[2]).toMatchObject({
    parent: 2,
    mate: 12,
    slide_offset: -9,
    slide_angle: 90,
    branch: 2,
  })
  await button('Carriage · 4 to 3').click()
  await field('Min travel').fill('-20')
  await expect(button('Accept')).toBeDisabled()
  await field('Min travel').fill('-60')
  await field('Max travel').fill('0')
  await field('Carriage offset').fill('1')
  await button('Accept').click()
  await button('Revolute · 2 to 1').click()
  await field('Spin').fill('90')
  await button('Accept').click()
  const linked = await rows()
  expect(linked[3]).toMatchObject({ parent: 3, mate: 13, travel_min: -60, travel_max: 0, z: 1 })
  const saved = readProject(await download(() => page.keyboard.press('Control+s')))
  expect(saved.instances).toEqual(linked)
  await page.reload()
  await button('Connecting rod · 3 to 2').click()
  await expect(field('Guide offset')).toHaveValue('-9.00')
  await expect(page.getByRole('combobox', { name: 'Linkage branch' })).toHaveValue('2')
  await page.keyboard.press('Escape')
  await button('Part 1 <3>').click()
  await search('Dissolve slider-crank linkage')
  const detached = await rows()
  expect(detached[3].x).toBeCloseTo(9)
  expect(detached[3].y).toBeCloseTo(-28)
  expect(detached[3].z).toBeCloseTo(5)
  expect(detached[3].angle).toBeCloseTo(90)
  expect(detached.slice(2).every((item) => !item.mate && !item.parent)).toBe(true)
  await page.locator('header [data-act=undo]').click()
  expect(await rows()).toEqual(linked)
  await page.locator('header [data-act=redo]').click()
  expect(await rows()).toEqual(detached)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await search('Joint sweep')
  const driver = page.getByRole('combobox', { name: 'Driver' })
  await expect(driver.locator('option')).toHaveCount(1)
  await button('Run sweep').click()
  const csv = await download(() => button('Export CSV').click())
  const samples = csv.split('\r\n').filter((line) => line.includes(',Placement,4,'))
  expect(samples).toHaveLength(11)
  for (const sample of samples) {
    const fields = sample.split(',').map(Number)
    expect(fields[9]).toBeCloseTo(9)
    expect(fields[10]).toBeCloseTo(fields[16])
    expect(fields[16]).toBeLessThan(0)
  }
  expect(await rows()).toEqual(linked)
})
