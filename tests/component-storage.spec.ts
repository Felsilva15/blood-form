import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('copied, mirrored and patterned placements retain the selected component after saving and reopening', async ({
  page,
}) => {
  const saved = (): Promise<Project> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const number = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const choose = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const pin = {
    name: 'Pin',
    material: 'Brass' as const,
    features: [feature({ shape: 1, width: 4, depth: 12 })],
  }
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  await openProject(page, {
    ...empty(),
    name: 'Pin jig',
    start_in_assembly: true,
    features: [feature({ width: 8, length: 4, depth: 3 })],
    components: [pin],
    instances: [origin, { ...origin, x: 24, component: 1 }],
  })
  const source = page.locator('#tree .row').nth(1)
  await source.click({ button: 'right' })
  await page.locator('#menu').getByRole('button', { name: 'Copy instance', exact: true }).click()
  await number('X offset').fill('90')
  await button('Accept').click()
  expect((await saved()).instances[2]).toMatchObject({ component: 1, x: 90 })
  await source.click()
  await choose('Mirror instance')
  await number('Plane offset').fill('44')
  await button('Accept').click()
  expect((await saved()).instances[3]).toMatchObject({ component: 1, parent: 2, mate: 9 })
  await source.click()
  await choose('Linear instance pattern')
  await number('Count').fill('3')
  await number('Step X').fill('12')
  await button('Apply').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Pin jig')
  const doc = await saved()
  expect(doc.components).toEqual([JSON.parse(JSON.stringify(pin))])
  expect(doc.instances.map((row) => row.component ?? 0)).toEqual([0, 1, 1, 1, 1, 1])
  expect(doc.instances.slice(4).map((row) => row.parent)).toEqual([2, 2])
})
