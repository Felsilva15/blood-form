import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { openProject } from './open-project.ts'
import { empty, feature, readProject } from '../src/project.ts'

test('create and edit a weldment, review stock after reload and export a mitered piece offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const spin = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const command = async (name: string) => {
    await click('Search commands')
    await page.getByPlaceholder('Search tools…').fill(name)
    await click(name)
  }
  await command('Structural member')
  await spin('Wall').fill('7')
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeDisabled()
  await spin('Wall').fill('1')
  await spin('Station 3 X').fill('100')
  await click('Accept')
  const row = page.locator('#tree .row').last()
  await expect(row).toContainText('Structural member 1')
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  await row.dblclick()
  await expect(spin('Station 3 X')).toHaveValue('100.0')
  // A thicker angle is invalid as an I beam until its wall is corrected.
  const section = page.getByRole('combobox', { name: 'Member section' })
  await section.selectOption('2')
  await spin('Wall').fill('5')
  await section.selectOption('3')
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeDisabled()
  await spin('Wall').fill('1')
  await click('Accept')
  await row.click()
  await command('Weldment cut list')
  await expect(page.locator('dialog:visible')).toContainText('I beam')
  const [piece] = await Promise.all([page.waitForEvent('download'), click('Export piece 2 STEP')])
  expect(await readFile(await piece.path(), 'utf8')).toContain('CLOSED_SHELL')
  await click('Done')
  const [csv] = await Promise.all([page.waitForEvent('download'), command('Export cut list CSV')])
  expect(
    (await readFile(await csv.path(), 'utf8')).trim().split('\n').at(-1)!.split(',').slice(8, 11).map(Number),
  ).toEqual([30, 100, 106])
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  expect(readProject(await readFile(await file.path(), 'utf8')).features.at(-1)).toMatchObject({
    shell_kind: 36,
    open_face: 3,
    thickness: 1,
  })
})

test('selected open sketch remains the associative centerline of a member', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const doc = empty()
  doc.features = [
    feature({
      name: 'Spine',
      datum: 39,
      rail: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 60, z: 0 },
        { x: 80, y: 60, z: 0 },
      ],
    }),
  ]
  await openProject(page, doc)
  await page.locator('#tree .row').last().click()
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Search commands')
  await page.getByPlaceholder('Search tools…').fill('Structural member')
  await click('Structural member')
  await expect(page.getByRole('combobox', { name: 'Member path' })).toHaveValue('1')
  await click('Accept')
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  expect(readProject(await readFile(await file.path(), 'utf8')).features.at(-1)).toMatchObject({
    shell_kind: 36,
    reference: 1,
    rail: [],
  })
})

test('pick construction points in a custom order and relink a station', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const doc = empty()
  doc.name = 'Guard'
  doc.features = [
    feature({ name: 'Foot', datum: 3 }),
    feature({ name: 'Return', datum: 3, x: 80, z: 60 }),
    feature({ name: 'Elbow', datum: 3, z: 60 }),
    feature({ name: 'Far end', datum: 3, x: 80, y: 50, z: 60 }),
  ]
  await openProject(page, doc)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Foot').click()
  await button('Elbow').click({ modifiers: ['Meta'] })
  await button('Return').click({ modifiers: ['Meta'] })
  await button('Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Structural member')
  await button('Structural member').click()
  await expect(page.getByLabel('Station 2', { exact: true })).toHaveValue('3')
  await page.getByLabel('Station 3', { exact: true }).selectOption('4')
  await button('Accept').click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  expect(readProject(await readFile(await file.path(), 'utf8')).features.at(-1)).toMatchObject({
    shell_kind: 36,
    profiles: [1, 3, 4],
    rail: [],
  })
})
