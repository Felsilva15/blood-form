import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))

async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
  await expect(page.getByRole('dialog')).toContainText(name)
}

test('search adds an editable instance grid as a single undo step, or a signed circular arc', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, {
    ...empty(),
    name: 'Fastened grid',
    start_in_assembly: true,
    features: [feature({ width: 8, length: 4, depth: 2 })],
    instances: [{ x: 0, y: 0, z: 0, angle: 90, fixed: true }],
  })
  await choose(page, 'Linear instance pattern')
  await field(page, 'Count').fill('3')
  await field(page, 'Step X').fill('12')
  await field(page, 'Rows').fill('2')
  await field(page, 'Row step Y').fill('0')
  await expect(button(page, 'Apply')).toBeDisabled()
  await expect(page.locator('#pattern-count')).toContainText('independent steps')
  await field(page, 'Row step Y').fill('10')
  await expect(page.locator('#pattern-count')).toContainText('5 new copies')
  expect((await saved(page)).instances).toHaveLength(1)
  await button(page, 'Apply').click()
  await expect(page.locator('.mates button')).toHaveCount(5)
  expect((await saved(page)).instances[5]).toMatchObject({ x: 24, y: 10, parent: 1 })
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('.mates button')).toHaveCount(0)
  await choose(page, 'Circular instance pattern')
  await field(page, 'Sweep').fill('-180')
  await field(page, 'Center X').fill('-20')
  await field(page, 'Count').fill('3')
  await page.getByLabel('Orientation', { exact: true }).selectOption({ label: 'Keep orientation' })
  await button(page, 'Apply').click()
  expect((await saved(page)).instances[2]).toMatchObject({ x: -40, parent: 1, angle: 0 })
  await page.reload()
  await button(page, 'Fastened · 3 to 1').click()
  await expect(field(page, 'X offset')).toHaveValue('-40.00')
  await field(page, 'X offset').fill('-48')
  await button(page, 'Accept').click()
  expect((await saved(page)).instances[2].x).toBe(-48)
  await choose(page, 'Linear instance pattern')
  await expect(page.getByLabel('Source instance')).toHaveValue('2')
  await button(page, 'Cancel').click()
  expect((await saved(page)).instances).toHaveLength(3)
})
