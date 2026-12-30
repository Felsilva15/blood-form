import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const current = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
const part = {
  ...empty(),
  start_in_assembly: true,
  name: 'Crank stand',
  features: [feature({ width: 64, length: 14, x: 24, depth: 4 })],
  components: [
    {
      name: 'Arm',
      material: 'Brass' as const,
      features: [feature({ width: 22, length: 10, x: 6, depth: 4 })],
    },
  ],
  instances: [
    { x: 0, y: 0, z: 0, angle: 0, fixed: true },
    { x: 0, y: 0, z: 5, angle: 0, component: 1, mate: 1, parent: 1 },
  ],
}

test('four-bar adds and dissolves a pair in one edit, persists the branch and sweeps the saved drive offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const search = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  await openProject(page, part)
  await expect(page.locator('#tools')).not.toContainText('Four-bar linkage')
  await button('Arm <2>').click()
  await search('Four-bar linkage')
  await expect(field('Crank radius')).toHaveValue('12.00')
  await page.keyboard.press('Escape')
  expect((await current(page)).instances).toEqual(part.instances)
  await button('Arm <2>').click()
  await search('Four-bar linkage')
  const branch = page.getByRole('combobox', { name: 'Linkage branch' })
  await branch.selectOption('2')
  await field('Fixed pivot X').fill('84')
  await expect(button('Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('Four-bar')
  await field('Fixed pivot X').fill('49')
  await button('Accept').click()
  let rows = (await current(page)).instances
  expect(rows[2]).toMatchObject({ parent: 2, component: 1, mate: 10, branch: 2, pivot_x: 49 })
  expect(rows[3]).toMatchObject({ parent: 3, component: 1, mate: 11 })
  await button('Rocker · 4 to 3').click()
  await field('Rocker offset').fill('2')
  await button('Accept').click()
  await button('Revolute · 2 to 1').click()
  await field('Spin').fill('55')
  await button('Accept').click()
  rows = (await current(page)).instances
  expect(rows[3].z).toBe(2)
  expect(rows[1].spin).toBe(55)
  const file = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const saved = readProject(await readFile(await (await file).path(), 'utf8'))
  expect(saved.instances).toEqual(rows)
  await page.reload()
  await button('Coupler · 3 to 2').click()
  await expect(branch).toHaveValue('2')
  await page.keyboard.press('Escape')
  await button('Arm <4>').click()
  await search('Dissolve four-bar linkage')
  expect((await current(page)).instances.slice(2).every((r) => !r.mate && !r.parent)).toBe(true)
  await page.locator('header [data-act=undo]').click()
  expect((await current(page)).instances).toEqual(rows)
  await page.locator('header [data-act=redo]').click()
  expect((await current(page)).instances.slice(2).every((r) => !r.mate && !r.parent)).toBe(true)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await search('Joint sweep')
  const driver = page.getByRole('combobox', { name: 'Driver' })
  await expect(driver.locator('option')).toHaveCount(1)
  await button('Run sweep').click()
  const csv = page.waitForEvent('download')
  await button('Export CSV').click()
  const data = await readFile(await (await csv).path(), 'utf8')
  expect(data.split('\r\n').filter((line) => line.includes(',Placement,4,'))).toHaveLength(11)
  expect((await current(page)).instances).toEqual(rows)
})
