import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'
import { extrusion } from './fixtures.ts'
import { pickPoint } from './fixture-picks.ts'

function controls(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const shape = page.getByRole('combobox', { name: 'Cell shape' })
  const command = async (name: string) => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const read = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  return { button, field, shape, command, read }
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
})
test('Cell Grid uses the selected face, validates the entire field and restores a blind grid after undo', async ({
  page,
}) => {
  const { button, field, shape, command, read } = controls(page)
  await expect(button('Cell Grid')).toHaveCount(0)
  await command('Cell Grid')
  await expect(page.getByText('Select one planar face for the cell grid.', { exact: true })).toBeVisible()
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await command('Cell Grid')
  await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
  await expect(shape).toHaveValue('0')
  await expect(field('Depth')).toBeHidden()
  await field('Edge clearance').fill('18')
  await expect(button('Accept')).toBeDisabled()
  await field('Edge clearance').fill('3')
  await shape.selectOption({ label: 'Triangle' })
  await field('Opening').fill('4')
  await field('Web thickness').fill('1.5')
  await field('Rotation').fill('10')
  await field('Rows').fill('3')
  await field('Face X').fill('35')
  await expect(button('Accept')).toBeDisabled()
  await field('Face X').fill('5')
  await button('Blind').click()
  await field('Depth').fill('55')
  await expect(button('Accept')).toBeDisabled()
  await field('Depth').fill('4')
  await button('Accept').click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await file.path(), 'utf8'))
  expect(saved.features[2]).toMatchObject({
    shell_kind: 38,
    name: 'Cell Grid 1',
    cut: true,
    through: false,
    open_face: 2,
    width: 4,
    thickness: 1.5,
    nx: 3,
    ny: 3,
    reference: 2,
    face: 1,
    offset_x: 5,
    angle: 10,
    radius: 3,
    depth: 4,
  })
  await page.reload()
  await button('Cell Grid 1').dblclick()
  await expect(shape).toHaveValue('2')
  await button('Through all').click()
  await expect(field('Depth')).toBeHidden()
  await button('Accept').click()
  expect((await read()).features[2].through).toBe(true)
  await page.keyboard.press('Control+z')
  expect((await read()).features[2]).toEqual(saved.features[2])
})
test('saved grid configuration and formulas change pitch and row count without changing support', async ({
  page,
}) => {
  const { button, field, shape, command, read } = controls(page)
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await command('Cell Grid')
  await button('Accept').click()
  await command('Part configurations')
  await page.getByLabel('Configuration name').fill('Honeycomb')
  await button('Save configuration').click()
  await page.reload()
  await button('Cell Grid 1').dblclick()
  await shape.selectOption({ label: 'Square' })
  await field('Columns').fill('6')
  await button('Accept').click()
  expect((await read()).features[2]).toMatchObject({ open_face: 1, nx: 6 })
  await command('Part configurations')
  await button('Apply Honeycomb').click()
  expect((await read()).features[2]).toMatchObject({ open_face: 0, nx: 3, reference: 2 })
  await command('Parameters')
  await page
    .getByRole('textbox', { name: 'Expressions' })
    .fill('let gap = 2\nthickness = gap\nwidth = gap * 2\nny = 3')
  await button('Apply').click()
  await button('Cell Grid 1').dblclick()
  await expect(field('Opening')).toHaveValue('4.00')
  await expect(field('Rows')).toHaveAttribute('readonly', '')
  await page.keyboard.press('Escape')
  expect((await read()).features[2]).toMatchObject({ ny: 3, thickness: 2, width: 4 })
})
test('Skip incomplete is opt-in, persists across shape edits and still rejects an empty field', async ({
  page,
}) => {
  const { button, field, shape, command, read } = controls(page)
  const fit = page.getByRole('combobox', { name: 'Cell fit' })
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await command('Cell Grid')
  await expect(fit).toHaveValue('0')
  await field('Face X').fill('38')
  await expect(button('Accept')).toBeDisabled()
  await fit.selectOption({ label: 'Skip incomplete' })
  await expect(button('Accept')).toBeEnabled()
  await shape.selectOption({ label: 'Square' })
  await expect(fit).toHaveValue('4')
  await field('Face X').fill('60')
  await expect(button('Accept')).toBeDisabled()
  await field('Face X').fill('38')
  await button('Accept').click()
  expect((await read()).features[2]).toMatchObject({ open_face: 4, offset_x: 38, nx: 3 })
  await page.reload()
  await button('Cell Grid 1').dblclick()
  await expect(fit).toHaveValue('4')
  await fit.selectOption({ label: 'Require all' })
  await expect(button('Accept')).toBeDisabled()
  await page.keyboard.press('Escape')
})
