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

test('sheet tabs keep their wall, signed end, pitch and holes through editing, suppression and reload', async ({
  page,
}) => {
  const { button, command, field, read, flat } = await sheet(page)
  await command('Sheet metal channel')
  await button('Accept').click()
  await expect(page.locator('#tools')).not.toContainText('Sheet tab')
  await command('Sheet tab')
  await field('Tab count').fill('2')
  await field('Tab pitch').fill('12')
  await expect(button('Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('shoulder')
  await field('Tab pitch').fill('22')
  await field('Signed length').fill('-14')
  await field('Hole radius').fill('2')
  await button('Accept').click()
  expect((await read()).features[1]).toMatchObject({
    shell_kind: 49,
    reference: 1,
    nx: 2,
    length: -14,
    radius: 2,
    dx: 22,
  })
  const drawing = await flat()
  expect(drawing.match(/\nCIRCLE\n/g)).toHaveLength(2)
  expect(drawing).toContain('90\n16\n70\n1')
  await command('Sheet metal properties')
  await expect(page.getByText(/Stock length includes/)).toBeVisible()
  await button('Done').click()
  await command('Part configurations')
  await page.getByLabel('Configuration name').fill('Mount')
  await button('Save configuration').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await read()).configurations?.[0].name).toBe('Mount')
  await page.reload()
  await button('Sheet tab 1').dblclick()
  await expect(field('Signed length')).toHaveValue('-14.00')
  await page.getByRole('combobox', { name: 'Wall' }).selectOption({ label: 'Right flange' })
  await expect(button('Accept')).toBeDisabled()
  await field('Tab count').fill('1')
  await button('Accept').click()
  expect((await read()).features[1].open_face).toBe(1)
  expect((await flat()).match(/\nCIRCLE\n/g)).toHaveLength(1)
  await command('Part configurations')
  await button('Apply Mount').click()
  expect(await flat()).toEqual(drawing)
  await page.getByTitle('Actions for Sheet tab 1').click({ force: true })
  await page.locator('#menu').getByRole('button', { name: 'Duplicate', exact: true }).click()
  await expect(button('Accept')).toBeDisabled()
  await field('Signed length').fill('11')
  await button('Accept').click()
  expect((await flat()).match(/\nCIRCLE\n/g)).toHaveLength(4)
  await page.getByTitle('Suppress Sheet tab 1 copy').click({ force: true })
  await page.reload()
  await button('Sheet tab 1').click()
  expect((await read()).features[2].hidden).toBe(true)
  expect(await flat()).toEqual(drawing)
  await command('Unfold sheet')
  await button('Accept').click()
  expect(await flat()).toEqual(drawing)
  await command('Refold sheet')
  expect((await read()).features[3].hidden).toBe(true)
})
