import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('Path flange adds and edits bends in the existing inspector, then unfolds and reloads offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await page.locator('#results').getByRole('button', { name, exact: true }).click({ timeout: 4000 })
  }
  const doc = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const download = async (name: string) => {
    const pending = page.waitForEvent('download')
    await command(name)
    return readFile(await (await pending).path(), 'utf8')
  }
  await openProject(page, { ...empty(), features: [feature({ width: 80, length: 50, depth: 2 })] })
  await command('Convert to sheet metal')
  await button('Accept').click()
  await expect(page.locator('#tools')).not.toContainText('Path flange')
  await command('Path flange')
  await page.getByRole('combobox', { name: 'Bend side' }).selectOption({ label: 'Both' })
  await button('Add point').click()
  await field('Point 3 up').fill('28')
  await expect(button('Accept')).toBeDisabled()
  await field('Point 3 up').fill('12')
  await button('Accept').click()
  const flange = (await doc()).features[2]
  expect(flange).toMatchObject({ shell_kind: 41, reference: 2, open_face: 2 })
  expect(flange.rail).toHaveLength(3)
  const dxf = await download('Export developed DXF')
  expect(dxf.match(/\nLINE\n/g)).toHaveLength(6)
  expect((await download('Export bend table CSV')).trim().split('\r\n')).toHaveLength(7)
  await page.reload()
  await button(flange.name).dblclick()
  await button('Remove point 3').click()
  await button('Accept').click()
  expect((await doc()).features[2].rail).toHaveLength(2)
  await page.locator('header [data-act=undo]').click()
  expect((await doc()).features[2]).toEqual(flange)
  await button(flange.name).click()
  await command('Unfold sheet')
  await button('Accept').click()
  expect((await doc()).features[3].shell_kind).toBe(31)
  expect(await download('Export developed DXF')).toEqual(dxf)
  await command('Refold sheet')
  expect((await doc()).features[3].hidden).toBe(true)
})
