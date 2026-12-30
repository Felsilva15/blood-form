import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const p = { x: 0, y: 0, z: 0, angle: 0 }
const block = feature({ width: 30, length: 16, depth: 6 })
const hole = feature({ width: 5, length: 4, depth: 3, x: 7, y: 3, z: 6, cut: true })
const doc: Project = {
  ...empty(),
  name: 'Fixture family',
  start_in_assembly: true,
  features: [block, hole],
  components: [
    { name: 'Nest <A>', material: 'Steel', features: [block, hole] },
    { name: 'Opposite hand', material: 'Brass', features: [block, { ...hole, x: -7 }] },
  ],
  instances: [
    p,
    { ...p, x: 50, angle: 18 },
    { ...p, y: 50, component: 1, angle_y: 20 },
    { ...p, x: 50, y: 50, component: 2 },
  ],
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function search(page: Page) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Find identical copies')
  await button(page, 'Find identical copies').click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})
test('search highlights shared and same-shape placements without changing links, history or project data', async ({
  page,
}) => {
  await openProject(page, doc)
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  const before = await saved()
  await expect(page.locator('#tools')).not.toContainText('Find identical copies')
  await search(page)
  const report = page.getByRole('dialog')
  await expect(report).toContainText('Matching shapes')
  await expect(report).toContainText('3 parts')
  await expect(report).toContainText('Shared by instances 1, 2')
  await expect(report).toContainText('Nest <A> · Steel')
  await expect(report).not.toContainText('Opposite hand')
  await button(page, 'Select group 1').click()
  await expect(page.locator('#message')).toContainText('3 selected')
  expect(await saved()).toBe(before)
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(button(page, 'Find identical copies')).toHaveCount(0)
})
test('no matches for the opposite-handed pair when the other placements are suppressed', async ({ page }) => {
  const only = structuredClone(doc)
  only.instances[1].suppressed = true
  only.instances[2].suppressed = true
  await openProject(page, only)
  await search(page)
  await expect(page.getByRole('dialog')).toContainText('No identical copies found.')
  await expect(button(page, 'Select group 1')).toHaveCount(0)
  await button(page, 'Done').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
