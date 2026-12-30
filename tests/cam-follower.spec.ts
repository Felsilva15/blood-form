import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Instance } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('cam follower adds from Search, reopens, sweeps and detaches at the solved position', async ({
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
  await openProject(page, {
    ...empty(),
    name: 'Roller',
    features: [feature({ shape: 1, width: 10, depth: 6 })],
  })
  const rig = {
    ...empty(),
    name: 'Cam rig',
    start_in_assembly: true,
    features: [feature({ width: 84, length: 64, depth: 3 })],
    components: [
      {
        name: 'Cam',
        material: 'Brass' as const,
        features: [feature({ x: 8, shape: 2, width: 44, length: 28, depth: 6 })],
      },
    ],
    instances: [
      { x: 0, y: 0, z: 0, angle: 0, fixed: true },
      { x: 0, y: 0, z: 5, angle: 0, parent: 1, mate: 1, component: 1 },
    ],
  }
  await openProject(page, rig)
  await expect(page.locator('#tools')).not.toContainText('Cam follower')
  const add = async () => {
    await button('Cam <2>').click()
    await search('Cam follower')
  }
  await add()
  await expect(field('Cam lift')).toHaveValue('16.00')
  await field('Nose radius').fill('22')
  await expect(button('Accept')).toBeDisabled()
  await page.keyboard.press('Escape')
  expect(await rows()).toEqual(rig.instances)
  await add()
  await field('Guide offset').fill('-19')
  await expect(button('Accept')).toBeDisabled()
  await field('Guide offset').fill('0')
  await field('Min travel').fill('19')
  await field('Max travel').fill('35')
  await button('Accept').click()
  await button('Cam <3>').click()
  await search('Replace component')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption({ label: 'Roller · Tab 1' })
  await button('Replace').click()
  await expect(button('Roller <3>')).toBeVisible()
  await button('Revolute · 2 to 1').click()
  await field('Spin').fill('60')
  await button('Accept').click()
  await button('Cam follower · 3 to 2').click()
  await expect(field('Roller radius')).toHaveValue('5.00')
  await field('Axial offset').fill('1')
  await button('Accept').click()
  const linked = await rows()
  expect(linked[2]).toMatchObject({
    mate: 14,
    parent: 2,
    component: 2,
    cam_base: 14,
    cam_nose: 14,
    cam_lift: 16,
    roller_radius: 5,
    travel_min: 19,
    travel_max: 35,
    z: 1,
  })
  const saved = readProject(await download(() => page.keyboard.press('Control+s')))
  expect(saved.instances).toEqual(linked)
  await page.reload()
  await button('Roller <3>').click()
  await search('Dissolve cam follower')
  const detached = await rows()
  expect(detached[2].x).toBeCloseTo(38 / Math.sqrt(3))
  expect(detached[2].z).toBeCloseTo(6)
  expect(detached[2].mate).toBeUndefined()
  expect(detached[2].cam_lift).toBeUndefined()
  await page.locator('header [data-act=undo]').click()
  expect(await rows()).toEqual(linked)
  await page.locator('header [data-act=redo]').click()
  expect(await rows()).toEqual(detached)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await search('Joint sweep')
  await expect(page.getByRole('combobox', { name: 'Driver' }).locator('option')).toHaveCount(1)
  await button('Run sweep').click()
  const report = await download(() => button('Export CSV').click())
  const travel = report
    .split('\r\n')
    .filter((line) => line.includes(',Placement,3,'))
    .map((line) => Number(line.split(',')[16]))
  expect(travel).toHaveLength(11)
  expect(Math.min(...travel)).toBeCloseTo(19)
  expect(Math.max(...travel)).toBeCloseTo(35)
  expect(await rows()).toEqual(linked)
})
