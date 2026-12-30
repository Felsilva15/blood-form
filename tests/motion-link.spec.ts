import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Instance } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('motion links capture local coordinates, change drivers, persist, sweep and release offline', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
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
  const p = { x: 0, y: 0, z: 0, angle: 0 }
  const doc = {
    ...empty(),
    name: 'Drive table',
    features: [feature({ width: 8, length: 6, depth: 2 })],
    start_in_assembly: true,
    instances: [
      { ...p, fixed: true },
      { ...p, mate: 1, parent: 1, spin: 20, spin_min: -30, spin_max: 30 },
      { ...p, mate: 2, parent: 1, travel: 4, x: 20 },
      { ...p, mate: 5, parent: 1, x: 40, cross_travel: 7 },
    ],
  }
  await openProject(page, doc)
  await expect(page.locator('#tools')).not.toContainText('Motion link')
  const add = async () => {
    await button('Part 1 <4>').click()
    await search('Motion link')
  }
  await add()
  await expect(field('Input zero')).toHaveValue('20.00')
  await field('Link ratio').fill('0')
  await expect(button('Accept')).toBeDisabled()
  await page.keyboard.press('Escape')
  expect(await rows()).toEqual(doc.instances)
  await add()
  await select('Link input').selectOption('3:2')
  await expect(field('Input zero')).toHaveValue('4.00')
  await select('Link output').selectOption('3')
  await select('Link input').selectOption('2:1')
  await expect(field('Y at zero')).toHaveValue('7.00')
  await field('Link ratio').fill('-0.5')
  await button('Accept').click()
  await button('Revolute · 2 to 1').click()
  await field('Spin').fill('30')
  await button('Accept').click()
  const linked = await rows()
  expect(linked[3]).toMatchObject({
    link_source: 1,
    link_target: 3,
    driver: 2,
    drive_zero: 20,
    ratio: -0.5,
    cross_travel: 7,
  })
  const saved = readProject(await download(() => page.keyboard.press('Control+s')))
  expect(saved.instances).toEqual(linked)
  await page.reload()
  await button('Part 1 <4>').click()
  await search('Remove motion link')
  const released = await rows()
  expect(released[3].driver).toBeUndefined()
  expect(released[3].cross_travel).toBeCloseTo(2)
  expect(released[3].mate).toBe(5)
  await page.locator('header [data-act=undo]').click()
  expect(await rows()).toEqual(linked)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  const placements = await download(() => search('Export instance placements CSV'))
  const row = placements.split('\r\n')[4].split(',')
  expect(Number(row[7])).toBe(2)
  expect(Number(row[9])).toBeCloseTo(2)
  await search('Joint sweep')
  const driver = select('Driver')
  await expect(driver.locator('option')).toHaveCount(4)
  await driver.selectOption('1:0')
  await button('Run sweep').click()
  const csv = await download(() => button('Export CSV').click())
  const lines = csv.split('\r\n').filter((line) => line.includes(',Placement,4,'))
  expect(lines).toHaveLength(11)
  for (const line of lines) {
    const f = line.split(',').map(Number)
    expect(f[17]).toBeCloseTo(7 - 0.5 * (f[3] - 20))
    expect(f[10]).toBeCloseTo(f[17])
  }
})
