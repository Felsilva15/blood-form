import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readProject } from '../src/project.ts'

test('Refold maps flat holes to bent stock and preserves editable cuts after reopening', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await page.locator('#results').getByRole('button', { name, exact: true }).click({ timeout: 3500 })
  }
  const read = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const positioned = async (x: string) => {
    if (!(await field('Center X').isVisible()))
      await page.getByText('Position', { exact: true }).click({ timeout: 2500 })
    await field('Center X').fill(x)
    await field('Center Y').fill('0')
  }
  for (const name of ['Sheet metal channel', 'Unfold sheet']) {
    await command(name)
    await button('Accept').click()
  }
  await button('Hole').click()
  const box = (await page.locator('#work').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await field('Diameter').fill('6')
  await positioned('45')
  await button('Accept').click()
  await command('Refold sheet')
  await expect(page.getByText('Carry flat through cuts', { exact: false })).toBeVisible()
  await button('Accept').click()
  const features = (await read()).features
  expect(features[3]).toMatchObject({ shell_kind: 32, reference: 2 })
  await command('Sheet metal properties')
  await expect(page.getByText('Net stock after refolding')).toBeVisible()
  await button('Done').click()
  await command('Unfold sheet')
  expect((await read()).features[3].hidden).toBe(true)
  await page.reload()
  await button(features[2].name).dblclick()
  await field('Diameter').fill('4')
  await button('Accept').click()
  await page.locator('#tree').getByRole('button', { name: features[3].name, exact: true }).click()
  await command('Refold sheet')
  expect((await read()).features).toHaveLength(4)
  const file = page.waitForEvent('download')
  await command('Export developed DXF')
  const text = await readFile(await (await file).path(), 'utf8')
  expect(text).toContain('CIRCLE')
  expect(text).toMatch(/\n40\n2(?:\.0+)?\n/)
})
