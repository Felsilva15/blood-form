import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, type Instance } from '../src/project.ts'
import { openProject } from './open-project.ts'

const saved = (page: Page): Promise<Instance[]> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).instances)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const origin = { x: 0, y: 0, z: 0, angle: 0 }
async function open(page: Page, instances: Instance[]) {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, {
    ...empty(),
    name: 'Gimbal',
    start_in_assembly: true,
    features: [feature({ width: 24, length: 18, depth: 5 })],
    instances,
  })
}

test('a tilted instance can be picked in the viewport, edited, undone, reopened and exported', async ({
  page,
}) => {
  await open(page, [origin])
  await button(page, 'Part 1 <1>').click()
  await button(page, 'Transform').click()
  await expect(field(page, 'Rotation X')).toHaveValue('0.00')
  await field(page, 'Rotation X').fill('10001')
  await expect(button(page, 'Accept')).toBeDisabled()
  await field(page, 'Rotation X').fill('25')
  await field(page, 'Rotation Y').fill('-35')
  await field(page, 'Rotation Z').fill('40')
  await button(page, 'Accept').click()
  expect((await saved(page))[0]).toMatchObject({ angle_x: 25, angle_y: -35, angle: 40 })
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page))[0]).toEqual(origin)
  await page.locator('header [data-act=redo]').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Gimbal')
  const area = await page.locator('#work').boundingBox()
  await page.mouse.click(area!.x + area!.width / 2, area!.y + area!.height / 2)
  await expect(page.locator('#tree .row.chosen')).toContainText('Part 1 <1>')
  await button(page, 'Transform').click()
  await expect(field(page, 'Rotation X')).toHaveValue('25.00')
  await expect(field(page, 'Rotation Y')).toHaveValue('-35.00')
  await field(page, 'Rotation Y').fill('90')
  await button(page, 'Cancel (Esc)').click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Export instance placements CSV')
  const ready = page.waitForEvent('download')
  await button(page, 'Export instance placements CSV').click()
  const csv = await readFile(await (await ready).path(), 'utf8')
  const [head, line] = csv.split('\r\n')
  expect(head).toContain('Rotation Z deg,Rotation X deg,Rotation Y deg')
  expect(line.split(',').slice(-3).map(Number)).toEqual([40, 25, -35])
})

test('mate editor restores spatial travel limits and permits detaching a tilted child at its true world pose', async ({
  page,
}) => {
  await open(page, [
    { ...origin, angle_x: 90, fixed: true },
    { ...origin, parent: 1, mate: 2, angle_y: 90, travel: 12 },
  ])
  await button(page, 'Slider · 2 to 1').click()
  await expect(field(page, 'Rotation Y')).toHaveValue('90.00')
  await field(page, 'Max travel').fill('11')
  await expect(button(page, 'Accept')).toBeDisabled()
  await field(page, 'Max travel').fill('20')
  await field(page, 'Travel').fill('15')
  await button(page, 'Accept').click()
  await page.reload()
  await button(page, 'Slider · 2 to 1').click()
  await expect(field(page, 'Max travel')).toHaveValue('20.00')
  await page.getByLabel('Fasten to').selectOption('0')
  await expect(field(page, 'X offset')).toHaveValue('15.00')
  expect(Number(await field(page, 'Z offset').inputValue())).toBeCloseTo(0)
  await button(page, 'Accept').click()
  const detached = (await saved(page))[1]
  expect(detached.mate).toBeUndefined()
  expect(detached.travel).toBeUndefined()
  expect(detached.x).toBeCloseTo(15)
  expect(detached.angle_x).toBeCloseTo(90)
  expect(detached.angle).toBeCloseTo(90)
})
