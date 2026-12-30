import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const name = 'Assembly configurations'
const button = (page: Page, text: string) => page.getByRole('button', { name: text, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const base = { ...origin, fixed: true }
const pin = { ...origin, x: -12, z: 8, component: 1, parent: 1, mate: 1, spin: 20, spin_min: 0 }
const gear = { ...origin, x: 12, z: 8, component: 1, parent: 1, mate: 7, driver: 2, ratio: -2 }
const rig: Project = {
  ...empty(),
  name: 'Fixture',
  start_in_assembly: true,
  features: [feature({ name: 'Plate', width: 60, length: 30, depth: 5 })],
  components: [
    { name: 'Gear', material: 'Brass', features: [feature({ name: 'Rotor', width: 12, length: 8 })] },
  ],
  instances: [base, pin, gear],
}
async function search(page: Page, title = name) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(title)
  await expect(button(page, title)).toBeVisible()
  await button(page, title).click()
}
async function save(page: Page, label: string) {
  await search(page)
  await page.getByLabel('Configuration name').fill(label)
  await button(page, 'Save configuration').click()
  await expect(page.getByRole('dialog')).toBeHidden()
}
async function apply(page: Page, label: string) {
  await search(page)
  await button(page, 'Apply ' + label).click()
}
async function download(page: Page, title: string) {
  const ready = page.waitForEvent('download')
  await search(page, title)
  return readFile(await (await ready).path(), 'utf8')
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})

test('assembly configurations replay the saved gear drive, fixing, suppression and material with undo and reload', async ({
  page,
}) => {
  await openProject(page, rig)
  await expect(page.locator('#tools')).not.toContainText(name)
  await save(page, 'Drive & mesh')
  await button(page, 'Revolute · 2 to 1').click()
  await page.getByRole('spinbutton', { name: 'Spin', exact: true }).fill('50')
  await button(page, 'Accept').click()
  await button(page, 'Part 1 <1>').click()
  await button(page, 'Fix / Unfix').click()
  await button(page, 'Gear <3>').click({ button: 'right' })
  await page.locator('#menu').getByRole('button', { name: 'Suppress', exact: true }).click()
  await page.locator('#details [data-menu=material]').click()
  await page.locator('#menu [data-choice=material1]').click()
  await save(page, 'Service')
  const changed = await saved(page)
  expect(changed.instances[0].fixed).toBeUndefined()
  expect(changed.instances[1].spin).toBe(50)
  expect(changed.instances[2].suppressed).toBe(true)
  expect(changed.material).toBe('Steel')
  await page.locator('footer [data-act=add-studio]').click()
  await page.reload()
  await page.getByRole('tab', { name: 'Fixture', exact: true }).click()
  await apply(page, 'Drive & mesh')
  const restored = await saved(page)
  expect(restored.instances).toEqual(rig.instances)
  expect(restored.material).toBe('Aluminum')
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page)).instances).toEqual(changed.instances)
  await page.locator('header [data-act=redo]').click()
  const poses = await download(page, 'Export instance placements CSV')
  expect(Number(poses.split('\r\n')[3].split(',').at(-1))).toBe(-40)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const copy = readProject(await readFile(await file.path(), 'utf8'))
  expect(copy.assembly_configurations).toEqual(restored.assembly_configurations)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await openProject(page, copy)
  await apply(page, 'Service')
  expect((await saved(page)).instances).toEqual(changed.instances)
  await save(page, 'SERVICE')
  expect((await saved(page)).assembly_configurations?.map((c) => c.name)).toEqual(['Drive & mesh', 'SERVICE'])
  await search(page)
  await button(page, 'Delete SERVICE').click()
  expect((await saved(page)).assembly_configurations).toHaveLength(1)
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, name)).toHaveCount(0)
  await expect(button(page, 'Part configurations')).toBeVisible()
})

test('applying a saved assembly keeps newer geometry and added instances but catches replaced sources', async ({
  page,
}) => {
  const replacement = {
    ...empty(),
    name: 'Longer stop',
    material: 'Steel' as const,
    features: [feature({ name: 'Arm', width: 19 })],
  }
  await openProject(page, replacement)
  await openProject(page, rig)
  await save(page, 'Working')
  await button(page, 'Gear <2>').click()
  await search(page, 'Update component from tab')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption({ label: 'Longer stop · Tab 1' })
  await button(page, 'Update all').click()
  await button(page, 'Insert').click()
  await page.locator('#properties [data-act=pick-part1]').click()
  await page.getByRole('spinbutton', { name: 'X offset', exact: true }).fill('60')
  await button(page, 'Accept').click()
  await save(page, 'Updated')
  await apply(page, 'Working')
  const after = await saved(page)
  expect(after.instances).toHaveLength(4)
  expect(after.instances[3]).toMatchObject({ component: 1, x: 60 })
  expect(after.components![0].name).toBe('Longer stop')
  expect(after.components![0].features[0].width).toBe(19)
  expect(after.components![0].material).toBe('Brass')
  expect(await download(page, 'Export BOM CSV')).toContain('Longer stop,Brass,3')
  await apply(page, 'Updated')
  expect((await saved(page)).components![0].material).toBe('Steel')
  await button(page, 'Longer stop <2>').click()
  await search(page, 'Replace component')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption('0')
  await button(page, 'Replace').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Fixture')
  const before = await saved(page)
  await apply(page, 'Working')
  await expect(page.locator('#configuration-feedback')).toContainText('different component')
  expect(await saved(page)).toEqual(before)
  await button(page, 'Close').click()
  await save(page, 'Working')
  expect((await saved(page)).assembly_configurations![0].instances[1].component).toBeUndefined()
})

test('invalid motion limits and deleting a detached saved driver leave the current state untouched', async ({
  page,
}) => {
  await openProject(page, {
    ...rig,
    instances: [base, { ...origin, component: 1, x: 4 }, { ...origin, component: 1, x: 20 }],
    assembly_configurations: [
      {
        name: 'Broken',
        material: 'Steel',
        materials: ['Steel'],
        instances: [base, { ...pin, spin: 200 }, gear],
      },
      { name: 'Drive', material: 'Graphite', materials: ['Aluminum'], instances: rig.instances },
    ],
  })
  const initial = await saved(page)
  await apply(page, 'Broken')
  await expect(page.locator('#configuration-feedback')).toContainText('motion limits')
  await button(page, 'Close').click()
  expect(await saved(page)).toEqual(initial)
  await button(page, 'Gear <2>').click()
  await button(page, 'Remove').click()
  await expect(page.locator('#toast')).toContainText('Broken')
  expect(await saved(page)).toEqual(initial)
  await apply(page, 'Drive')
  expect((await saved(page)).instances).toEqual(rig.instances)
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page)).instances).toEqual(initial.instances)
})
