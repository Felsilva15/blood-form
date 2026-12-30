import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { openProject } from './open-project.ts'
import { empty, feature, readProject } from '../src/project.ts'

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const spin = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
async function command(page: Page, name: string) {
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill(name)
  await button(page, name).click()
}
async function snapshot(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  return readProject(await readFile(await file.path(), 'utf8'))
}
test('closed member follows the selected sketch after save, reload and a source resize', async ({ page }) => {
  const outline = feature({ name: 'Frame path', sketch: true, width: 80, length: 60 })
  await openProject(page, { ...empty(), name: 'Loop frame', features: [outline] })
  await button(page, 'Frame path').click()
  await command(page, 'Structural member')
  await expect(page.getByRole('combobox', { name: 'Member path' })).toHaveValue('1')
  await button(page, 'Accept').click()
  const row = button(page, 'Closed structural member 1')
  await expect(row).toBeVisible()
  expect((await snapshot(page)).features.at(-1)).toMatchObject({ shell_kind: 37, reference: 1, rail: [] })
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  await button(page, 'Frame path').dblclick()
  await spin(page, 'Width').fill('100')
  await button(page, 'Accept').click()
  await row.click()
  await command(page, 'Weldment cut list')
  const [piece] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Export piece 4 STEP').click(),
  ])
  expect(await readFile(await piece.path(), 'utf8')).toContain('CLOSED_SHELL')
  await button(page, 'Done').click()
  const [csv] = await Promise.all([page.waitForEvent('download'), command(page, 'Export cut list CSV')])
  const rows = (await readFile(await csv.path(), 'utf8'))
    .trim()
    .split('\n')
    .slice(1)
    .map((row) => row.split(','))
  expect(rows.length).toBe(4)
  expect(rows.map((row) => Number(row[9]))).toEqual([100, 60, 100, 60])
  expect(rows.map((row) => Number(row[10]))).toEqual([112, 72, 112, 72])
  expect(rows[3].slice(22, 25)).toEqual(rows[0].slice(19, 22))
})

test('manual closed path adds a splice on the closing leg and rejects a twisted return', async ({ page }) => {
  await command(page, 'Closed structural member')
  await spin(page, 'Station 3 Z').fill('10')
  await expect(button(page, 'Accept')).toBeDisabled()
  await spin(page, 'Station 3 Z').fill('0')
  await button(page, 'Add station').click()
  await expect(spin(page, 'Station 5 Y')).toHaveValue('30.0')
  await button(page, 'Remove station 5').click()
  await page.getByRole('combobox', { name: 'Member section' }).selectOption('2')
  await spin(page, 'Roll').fill('25')
  await button(page, 'Accept').click()
  const f = (await snapshot(page)).features.at(-1)!
  expect(f).toMatchObject({ shell_kind: 37, reference: 0, angle: 25, open_face: 2 })
  expect(f.rail).toHaveLength(4)
})

test('three picked construction points close in the order chosen and retain their links', async ({
  page,
}) => {
  const doc = {
    ...empty(),
    name: 'Triangular frame',
    features: [
      feature({ name: 'Foot', datum: 3 }),
      feature({ name: 'Far end', datum: 3, x: 80, y: 60, z: 30 }),
      feature({ name: 'Elbow', datum: 3, x: 80 }),
    ],
  }
  await openProject(page, doc)
  await button(page, 'Foot').click()
  await button(page, 'Elbow').click({ modifiers: ['Meta'] })
  await button(page, 'Far end').click({ modifiers: ['Meta'] })
  await command(page, 'Closed structural member')
  await expect(page.getByLabel('Station 2', { exact: true })).toHaveValue('3')
  await button(page, 'Accept').click()
  expect((await snapshot(page)).features.at(-1)).toMatchObject({
    shell_kind: 37,
    profiles: [1, 3, 2],
    rail: [],
  })
})
