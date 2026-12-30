import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { openProject } from './open-project.ts'
import { empty, feature, readProject } from '../src/project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const guide = feature({
  name: 'Pipe spine',
  datum: 39,
  rail: [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 60, z: 0 },
    { x: 80, y: 60, z: 0 },
  ],
})
const spiral = feature({ name: 'Coil path', datum: 22, width: 30, pitch: 12, turns: 1.25 })
async function startPipe(page: Page, path: string) {
  await button(page, path).click()
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Pipe')
  await button(page, 'Pipe').click()
}
async function save(page: Page) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  return readProject(await readFile(await d.path(), 'utf8'))
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
test('create, relink, save and edit a pipe without leaving the offline inspector', async ({ page }) => {
  await openProject(page, { ...empty(), features: [guide, spiral] })
  await startPipe(page, 'Pipe spine')
  const path = page.getByRole('combobox', { name: 'Pipe path' })
  const diameter = page.getByRole('spinbutton', { name: 'Outer diameter', exact: true })
  const wall = page.getByRole('spinbutton', { name: 'Wall thickness', exact: true })
  const accept = button(page, 'Accept')
  await expect(path).toHaveValue('1')
  await diameter.fill('8')
  await wall.fill('4')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('half the diameter')
  await wall.fill('1.5')
  await accept.click()
  await page.reload()
  await button(page, 'Pipe 1').dblclick()
  await expect(wall).toHaveValue('1.5')
  expect(Number(await diameter.inputValue())).toBe(8)
  await path.selectOption('2')
  await diameter.fill('14')
  await expect(accept).toBeDisabled()
  await diameter.fill('5')
  await wall.fill('0')
  await accept.click()
  const doc = await save(page)
  expect(doc.features[2]).toMatchObject({ shell_kind: 45, reference: 2, width: 5, thickness: 0 })
})
test('a pipe used as a cutter keeps both its operation and guide', async ({ page }) => {
  const first = feature({ width: 36, length: 36, depth: 24 })
  const crossing = feature({
    name: 'Side bore',
    datum: 39,
    support: 1,
    rail: [
      { x: -30, y: 12, z: 0 },
      { x: 30, y: 12, z: 0 },
    ],
  })
  await openProject(page, { ...empty(), features: [first, crossing] })
  await startPipe(page, 'Side bore')
  await button(page, 'Cut').click()
  await page.getByRole('spinbutton', { name: 'Wall thickness', exact: true }).fill('0')
  await button(page, 'Accept').click()
  expect((await save(page)).features[2]).toMatchObject({
    shell_kind: 45,
    reference: 2,
    width: 6,
    thickness: 0,
    cut: true,
  })
})
