import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

const fixture = {
  ...empty(),
  name: 'Jaw clamp',
  features: [
    feature({ name: 'Foot', width: 70, length: 32, depth: 4 }),
    feature({ name: 'Rim', sketch: true, width: 8, length: 12, x: -18, z: 4 }),
    feature({ name: 'Jaw', profile: 2, depth: 8 }),
  ],
}
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
const form = (page: Page) => page.getByRole('dialog')
const action = (page: Page, name: string) => form(page).getByRole('button', { name, exact: true }).click()
const row = (page: Page, i: number) =>
  form(page)
    .locator('select[data-key=step]')
    .nth(i - 1)
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await page.getByRole('button', { name, exact: true }).click()
  await expect(form(page)).toBeVisible()
}
async function copy(page: Page) {
  await search(page, 'Copy features')
  await row(page, 1).selectOption('')
  await row(page, 2).selectOption('2')
  await row(page, 3).selectOption('3')
  await action(page, 'Copy')
  await expect(form(page)).toBeHidden()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, fixture)
})
test('history paste, undo, redo and reload retain the independent, translated jaw', async ({ page }) => {
  await copy(page)
  await search(page, 'Paste features')
  await form(page).getByLabel('Move X').fill('36')
  await form(page).getByLabel('Folder').fill('Other jaw')
  await action(page, 'Paste')
  await expect(form(page)).toBeHidden()
  const rows = (await stored(page)).features
  expect(rows).toHaveLength(5)
  expect(rows[3]).toMatchObject({ x: 18, folder: 'Other jaw' })
  expect(rows[4].profile).toBe(4)
  await page.locator('[data-act=undo]').click()
  expect((await stored(page)).features).toHaveLength(3)
  await page.locator('[data-act=redo]').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(fixture.name)
  expect((await stored(page)).features).toEqual(rows)
})
test('move refuses an invalid dependency and accepts a correction atomically', async ({ page }) => {
  const before = await stored(page)
  await search(page, 'Move features')
  await row(page, 1).selectOption('')
  await row(page, 2).selectOption('')
  await row(page, 3).selectOption('3')
  await action(page, 'Move')
  await expect(form(page).getByRole('alert')).toContainText('must stay after')
  expect(await stored(page)).toEqual(before)
  await row(page, 2).selectOption('2')
  await action(page, 'Move')
  await expect(form(page)).toBeHidden()
  const moved = (await stored(page)).features
  expect(moved.map((f) => f.name)).toEqual(['Rim', 'Jaw', 'Foot'])
  expect(moved[1].profile).toBe(1)
  await page.locator('[data-act=undo]').click()
  expect(await stored(page)).toEqual(before)
})
test('paste into an empty tab keeps links within the new part', async ({ page }) => {
  await copy(page)
  await page.locator('footer [data-act=add-studio]').click()
  await search(page, 'Paste features')
  await action(page, 'Paste')
  await expect(form(page)).toBeHidden()
  const items = page.locator('#tree [data-act=feature]')
  await expect(items).toHaveText(['Rim', 'Jaw'])
  await page.locator('#project-tabs [data-act=project-tab0]').click()
  await expect(items).toHaveText(['Foot', 'Rim', 'Jaw'])
})
test('Play history pauses for manual seeks and releases its timer on escape', async ({ page }) => {
  const before = await stored(page)
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Play history')
  const play = page.getByRole('button', { name: 'Play history', exact: true })
  await expect(play).toBeVisible({ timeout: 1500 })
  await page.clock.install()
  await play.click()
  const slider = page.getByRole('slider', { name: 'History position' })
  await expect(slider).toHaveValue('0')
  await page.clock.fastForward(1000)
  await expect(slider).toHaveValue('1')
  await page.getByRole('button', { name: 'Pause playback' }).click()
  await page.clock.fastForward(5000)
  await expect(slider).toHaveValue('1')
  await page.getByRole('button', { name: 'Resume playback' }).click()
  await page.clock.fastForward(1000)
  await expect(slider).toHaveValue('2')
  await slider.press('ArrowLeft')
  await page.clock.fastForward(5000)
  await expect(slider).toHaveValue('1')
  await page.getByRole('button', { name: 'Resume playback' }).click()
  await page.clock.runFor(2000)
  await expect(slider).toHaveValue('3')
  await page.getByRole('button', { name: 'Replay history' }).click()
  await expect(slider).toHaveValue('0')
  await page.keyboard.press('Escape')
  await page.clock.fastForward(5000)
  await expect(slider).toHaveCount(0)
  expect(await stored(page)).toEqual(before)
})

test('Compute all rebuilds the current history range without changing selection, project or undo', async ({
  page,
}) => {
  const before = await stored(page)
  const run = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    const cmd = page.getByRole('button', { name, exact: true })
    await expect(cmd).toBeVisible({ timeout: 2000 })
    await cmd.click()
  }
  await page.locator('#tree [data-act=feature]').nth(1).click()
  await run('Compute all')
  await expect(page.locator('#toast')).toContainText('Rebuilt 3 of 3 steps')
  await expect(page.locator('#tree [data-act=feature]').nth(1)).toHaveAttribute('aria-pressed', 'true')
  await run('Roll to start')
  const slider = page.getByRole('slider', { name: 'History position' })
  await slider.press('ArrowRight')
  await run('Compute all')
  await expect(page.locator('#toast')).toContainText('Rebuilt 1 of 3 steps')
  await expect(slider).toHaveValue('1')
  await page.keyboard.press('Escape')
  expect(await stored(page)).toEqual(before)
})
