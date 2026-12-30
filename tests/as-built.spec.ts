import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const o = { x: 0, y: 0, z: 0, angle: 0 }
const fixture: Project = {
  ...empty(),
  name: 'Hinge',
  start_in_assembly: true,
  features: [feature({ width: 6, length: 4, depth: 2 })],
  instances: [
    { ...o, fixed: true },
    { ...o, x: 12 },
    { ...o, suppressed: true },
    { ...o, y: 8, z: 4 },
  ],
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const box = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))

test('as-built pivot keeps its zero pose, edits in the mate inspector and detaches after reopening', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, fixture)
  await expect(page.locator('#tools')).not.toContainText('As-built joint')
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('As-built joint')
  await button(page, 'As-built joint').click()
  await expect(box(page, 'Moving instance').locator('option')).toHaveCount(2)
  await box(page, 'Moving instance').selectOption('3')
  await expect(box(page, 'Anchor').locator('option')).toHaveCount(2)
  await box(page, 'Moving instance').selectOption('1')
  await expect(box(page, 'Anchor').locator('option')).toHaveCount(1)
  await box(page, 'Moving instance').selectOption('3')
  await box(page, 'Anchor').selectOption('0')
  await box(page, 'Mate type').selectOption({ label: 'Revolute' })
  await box(page, 'Coordinates').selectOption({ label: 'World' })
  await field(page, 'Joint Z').fill('10001')
  await button(page, 'Create joint').click()
  await expect(page.locator('dialog [role=alert]')).not.toBeEmpty()
  expect((await stored(page)).instances).toEqual(fixture.instances)
  await field(page, 'Joint Z').fill('4')
  await field(page, 'Joint rotation Y').fill('90')
  await button(page, 'Create joint').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const captured = (await stored(page)).instances
  expect(captured[3]).toMatchObject({ parent: 1, mate: 1, x: 0, y: 8, z: 4, joint_y: -8, joint_ry: 90 })
  await page.locator('header [data-act=undo]').click()
  expect((await stored(page)).instances).toEqual(fixture.instances)
  await page.locator('header [data-act=redo]').click()
  expect((await stored(page)).instances).toEqual(captured)
  await button(page, 'Revolute · 4 to 1').click()
  await field(page, 'Joint Y').fill('-7')
  await field(page, 'Spin').fill('90')
  await button(page, 'Accept').click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await download.path(), 'utf8'))
  expect(saved.instances[3]).toMatchObject({ joint_y: -7, joint_ry: 90, spin: 90 })
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await button(page, 'Revolute · 4 to 1').click()
  await expect(field(page, 'Joint Y')).toHaveValue('-7.00')
  await box(page, 'Fasten to').selectOption({ label: 'Free placement' })
  await button(page, 'Accept').click()
  const detached = (await stored(page)).instances[3]
  expect(detached.parent).toBeUndefined()
  expect(detached.joint_y).toBeUndefined()
  expect(detached.y).toBeCloseTo(1, 8)
  expect(detached.z).toBeCloseTo(11, 8)
  expect(detached.angle_x).toBeCloseTo(90, 8)
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, 'As-built joint')).toHaveCount(0)
})
