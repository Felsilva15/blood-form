import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readProject } from '../src/project.ts'
test('open hems can be edited, suppressed, restored by configuration and driven by dimensions', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const select = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const read = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const flat = async () => {
    const file = page.waitForEvent('download')
    await select('Export flat pattern DXF')
    return readFile(await (await file).path(), 'utf8')
  }
  await select('Sheet metal channel')
  await page.getByText('Hems and returns', { exact: true }).click({ timeout: 3500 })
  await expect(field('Right return angle')).toHaveValue('180.00')
  await field('Right hem').fill('28')
  await expect(button('Accept')).toBeDisabled()
  await field('Right hem').fill('10')
  await field('Left hem').fill('8')
  await field('Left return angle').fill('-90')
  await button('Accept').click()
  expect((await read()).features[0]).toMatchObject({ left_hem: 8, right_hem: 10, left_hem_angle: -90 })
  const first = await flat()
  expect(first.match(/\nLINE\n/g)).toHaveLength(4)
  await select('Part configurations')
  await page.getByLabel('Configuration name').fill('Returned')
  await button('Save configuration').click()
  await page.reload()
  await button('Sheet metal channel 1').dblclick()
  await expect(field('Left hem')).toHaveValue('8.00')
  await field('Left hem').fill('0')
  await field('Right hem').fill('0')
  await button('Accept').click()
  expect((await flat()).match(/\nLINE\n/g)).toHaveLength(2)
  await select('Part configurations')
  await button('Apply Returned').click()
  expect(await flat()).toEqual(first)
  await select('Parameters')
  await page
    .getByRole('textbox', { name: 'Expressions' })
    .fill('let lip = 3\nright_hem = 4 * lip\nright_hem_angle = -100')
  await button('Apply').click()
  await button('Sheet metal channel 1').dblclick()
  await expect(field('Right hem')).toHaveValue('12.00')
  await expect(field('Right return angle')).toHaveAttribute('readonly', '')
  await page.keyboard.press('Escape')
  await select('Sheet metal properties')
  await expect(page.getByText('Right hem bend', { exact: true })).toBeVisible()
})
