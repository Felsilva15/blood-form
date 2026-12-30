import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))

function jointFixture(): Project {
  return {
    ...empty(),
    name: 'Joinery fixture',
    start_in_assembly: true,
    features: [feature({ name: 'Shelf', width: 70, length: 36, depth: 4 })],
    components: [
      {
        name: 'Riser',
        material: 'Steel',
        features: [feature({ name: 'Wall', width: 70, length: 24, depth: 3 })],
      },
    ],
    instances: [
      { x: 34, y: -16, z: 17, angle: 39, angle_y: 12, angle_x: 45, fixed: true },
      { x: 0, y: 21, z: 12, angle: 0, angle_x: 90, component: 1, parent: 1 },
    ],
  }
}

async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
  await expect(page.getByRole('dialog')).toContainText(name)
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})

test('finger machining accepts two separate histories in one undo transaction', async ({ page }) => {
  const doc = jointFixture()
  doc.instances[1].y = 18
  await openProject(page, doc)
  await choose(page, 'Finger joint')
  await field(page, 'Pairs').fill('2')
  await field(page, 'Clearance').fill('14')
  await expect(button(page, 'Apply')).toBeDisabled()
  await field(page, 'Clearance').fill('0.2')
  await expect(button(page, 'Apply')).toBeEnabled()
  await page.getByLabel('Start with', { exact: true }).selectOption({ label: 'Tab' })
  await expect(page.locator('#joint-fit')).toContainText('3')
  expect((await saved(page)).features).toHaveLength(1)
  await button(page, 'Apply').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await saved(page)).features[1]).toMatchObject({ cut: true, nx: 2 })
  expect((await saved(page)).components![0].features[1]).toMatchObject({ cut: true, nx: 3 })
  await page.locator('header [data-act=undo]').click()
  expect((await saved(page)).features).toHaveLength(1)
  expect((await saved(page)).components![0].features).toHaveLength(1)
  await page.locator('header [data-act=redo]').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await switchWorkspace(page, 'Model')
  await expect(page.locator('#left')).toContainText('Finger recess')
  expect((await saved(page)).components![0].features).toHaveLength(2)
})

test('tab fit previews can be cancelled or reopened offline with three chamfered tabs', async ({ page }) => {
  const doc = jointFixture()
  doc.instances[1].z = 2
  await openProject(page, doc)
  await choose(page, 'Tab and slot')
  await button(page, 'Cancel').click()
  expect((await saved(page)).features).toHaveLength(1)
  await choose(page, 'Tab and slot')
  await field(page, 'Tab width').fill('10')
  await field(page, 'Tabs').fill('3')
  await page.getByText('Tab details', { exact: true }).click()
  await field(page, 'Tip chamfer').fill('1')
  await button(page, 'Apply').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  const after = await saved(page)
  expect(after.features[1].path).toHaveLength(6)
  expect(after.components![0].features[1]).toMatchObject({ cut: true, width: 10.2, nx: 3 })
})

test('routed T joints check cutter size before touching either component', async ({ page }) => {
  const doc = jointFixture()
  doc.instances[1].z = 2
  await openProject(page, doc)
  await choose(page, 'Tab and slot')
  await field(page, 'Tab width').fill('12')
  await field(page, 'Tabs').fill('2')
  await page.getByText('Router relief', { exact: true }).click()
  await page.getByLabel('Corner relief', { exact: true }).selectOption({ label: 'T-bone' })
  await field(page, 'Bit diameter').fill('6')
  await expect(button(page, 'Apply')).toBeDisabled()
  await field(page, 'Bit diameter').fill('1')
  await expect(button(page, 'Apply')).toBeEnabled()
  await page.getByLabel('T-bone wall', { exact: true }).selectOption({ label: 'Shorter' })
  for (const label of ['None', 'Dogbone', 'T-bone']) {
    await page.getByLabel('Corner relief', { exact: true }).selectOption({ label })
    await expect(button(page, 'Apply')).toBeEnabled()
  }
  await page.getByLabel('Relieve tab roots', { exact: true }).selectOption({ label: 'No' })
  await button(page, 'Apply').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const project = await saved(page)
  expect(project.features.length).toBe(2)
  expect(project.components![0].features.filter((f) => f.shape === 1)).toHaveLength(4)
})
