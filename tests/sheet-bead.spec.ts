import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readProject } from '../src/project.ts'

async function sheet(page: Page) {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await page.locator('#results').getByRole('button', { name, exact: true }).click({ timeout: 3000 })
  }
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const read = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const flat = async () => {
    const file = page.waitForEvent('download')
    await command('Export developed DXF')
    return readFile(await (await file).path(), 'utf8')
  }
  return { button, command, field, read, flat }
}

test('sheet beads stay editable through configurations, flat export and refolding', async ({ page }) => {
  const { button, command, field, read, flat } = await sheet(page)
  await command('Sheet metal channel')
  await button('Accept').click()
  await command('Sheet bead')
  await field('Side ramp').fill('8')
  await expect(button('Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('flat crown')
  await field('Side ramp').fill('4')
  await field('Signed depth').fill('-3')
  await field('Rotation').fill('18')
  await button('Accept').click()
  expect((await read()).features[1]).toMatchObject({
    shell_kind: 48,
    reference: 1,
    angle: 18,
    radius: 4,
    depth: -3,
    second: 6,
  })
  const first = await flat()
  expect(first.match(/\nFORM_DOWN\n/g)).toHaveLength(2)
  await command('Sheet metal properties')
  await expect(page.getByText('Forming preserves the nominal blank outline.', { exact: false })).toBeVisible()
  await button('Done').click()
  await command('Part configurations')
  await page.getByLabel('Configuration name').fill('Pressed')
  await button('Save configuration').click()
  await page.reload()
  await button('Sheet bead 1').dblclick()
  await expect(field('Signed depth')).toHaveValue('-3.00')
  await field('Signed depth').fill('4')
  await field('Along web').fill('6')
  await button('Accept').click()
  expect((await flat()).match(/\nFORM_UP\n/g)).toHaveLength(2)
  await command('Part configurations')
  await button('Apply Pressed').click()
  expect(await flat()).toEqual(first)
  await command('Unfold sheet')
  await button('Accept').click()
  await command('Refold sheet')
  expect((await read()).features[2].hidden).toBe(true)
  await button('Sheet bead 1').click()
  expect(await flat()).toEqual(first)
})

test('duplicated stamps preserve references through suppression and reload', async ({ page }) => {
  const { button, command, field, read, flat } = await sheet(page)
  await command('Sheet metal channel')
  await button('Accept').click()
  await command('Sheet bead')
  await field('Across web').fill('-12')
  await button('Accept').click()
  await page.getByTitle('Actions for Sheet bead 1').click({ force: true })
  await page.locator('#menu').getByRole('button', { name: 'Duplicate', exact: true }).click()
  await expect(button('Accept')).toBeDisabled()
  expect((await read()).features).toHaveLength(2)
  await field('Across web').fill('12')
  await button('Accept').click()
  await page.reload()
  await button('Sheet bead 1 copy').click()
  expect((await flat()).match(/\nFORM_UP\n/g)).toHaveLength(4)
  await page.getByTitle('Suppress Sheet bead 1 copy').click({ force: true })
  await page.reload()
  expect((await read()).features[2]).toMatchObject({
    shell_kind: 48,
    hidden: true,
    reference: 1,
    offset_x: 12,
  })
  await button('Sheet bead 1').click()
  expect((await flat()).match(/\nFORM_UP\n/g)).toHaveLength(2)
  await page.getByTitle('Actions for Sheet bead 1 copy').click({ force: true })
  await page.locator('#menu').getByRole('button', { name: 'Unsuppress', exact: true }).click()
  await button('Sheet bead 1 copy').click()
  expect((await flat()).match(/\nFORM_UP\n/g)).toHaveLength(4)
})
