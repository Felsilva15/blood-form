import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readProject } from '../src/project.ts'

test('sheet perforations use the existing inspector, live validation, saved dimensions and net developed export', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click({ timeout: 3000 })
  }
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const read = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const flat = async () => {
    const file = page.waitForEvent('download')
    await command('Export developed DXF')
    return readFile(await (await file).path(), 'utf8')
  }
  await command('Sheet metal channel')
  await button('Accept').click()
  await command('Sheet perforation')
  await expect(field('Row stagger')).toHaveValue('6.00')
  await field('Edge clearance').fill('25')
  await expect(button('Accept')).toBeDisabled()
  await field('Edge clearance').fill('3')
  await field('Rows').fill('2')
  await button('Accept').click()
  expect((await read()).features[1]).toMatchObject({
    shell_kind: 30,
    reference: 1,
    ny: 2,
    nx: 3,
    thickness: 3,
  })
  const first = await flat()
  expect(first.match(/\nCIRCLE\n/g)).toHaveLength(6)
  await command('Sheet metal properties')
  await expect(page.getByText('Net stock after perforation')).toBeVisible()
  await button('Done').click()
  await command('Part configurations')
  await page.getByLabel('Configuration name').fill('Vented')
  await button('Save configuration').click()
  await page.reload()
  await button('Sheet perforation 1').dblclick()
  await field('Columns').fill('1')
  await field('Row stagger').fill('0')
  await page.getByRole('combobox', { name: 'Wall', exact: true }).selectOption({ label: 'Right flange' })
  await button('Accept').click()
  expect((await read()).features[1].open_face).toBe(1)
  expect((await flat()).match(/\nCIRCLE\n/g)).toHaveLength(2)
  await command('Part configurations')
  await button('Apply Vented').click()
  expect(await flat()).toEqual(first)
  await command('Parameters')
  await page.getByRole('textbox', { name: 'Expressions' }).fill('nx = 2\nwidth = 5\nradius = 3')
  await button('Apply').click()
  await button('Sheet perforation 1').dblclick()
  await expect(field('Hole diameter')).toHaveValue('5.00')
  await expect(field('Row stagger')).toHaveAttribute('readonly', '')
  await page.keyboard.press('Escape')
  expect((await flat()).match(/\nCIRCLE\n/g)).toHaveLength(4)
})

test('Unfold and Refold keep punched centers and re-export the exact blank offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await page.locator('#results').getByRole('button', { name, exact: true }).click({ timeout: 3500 })
  }
  const read = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  for (const name of ['Sheet metal channel', 'Sheet perforation', 'Unfold sheet']) {
    await command(name)
    await button('Accept').click()
  }
  expect((await read()).features[2]).toMatchObject({ reference: 1, shell_kind: 31, hidden: false })
  const dxf = page.waitForEvent('download')
  await command('Export developed DXF')
  expect((await readFile(await (await dxf).path(), 'utf8')).match(/\nCIRCLE\n/g)).toHaveLength(12)
  const csv = page.waitForEvent('download')
  await command('Export bend table CSV')
  const table = (await readFile(await (await csv).path(), 'utf8')).trim().split('\r\n')
  expect(table[0]).toContain('Blank volume mm3')
  expect(Number(table[1].split(',').at(-1))).toBeGreaterThan(0)
  await command('Refold sheet')
  expect((await read()).features[2].hidden).toBe(true)
  await page.reload()
  await button('Unfold sheet').click()
  await command('Unfold sheet')
  const doc = await read()
  expect(doc.features).toHaveLength(3)
  expect(doc.features[2].hidden).toBe(false)
})
