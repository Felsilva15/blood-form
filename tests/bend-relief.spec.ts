import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('end reliefs and an opening across a bend survive unfold, edit, refold and reopen offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(gallery.read(450, 3)))
  const relief = 'Refold with bend reliefs'
  expect(doc.features.pop()?.name).toBe(relief)
  await openProject(page, doc)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const action = async (name: string) => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await page.locator('#results').getByRole('button', { name, exact: true }).click()
  }
  const stored = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const download = async (name: string) => {
    const next = page.waitForEvent('download', { timeout: 8000 })
    await action(name)
    return readFile(await (await next).path(), 'utf8')
  }
  const initial = await stored()
  await action(relief)
  await expect(page.getByText('Carry rectangular through cuts', { exact: false })).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await stored()).toEqual(initial)
  await action(relief)
  await button('Accept').click()
  const built = await stored()
  expect(built.features[4]).toMatchObject({ shell_kind: 32, open_face: 1, reference: 2 })
  await action('Sheet metal properties')
  await expect(page.locator('dialog .stat').filter({ hasText: 'Net bend length' })).toContainText(
    '54.0000 mm',
  )
  await button('Done').click()
  const before = await download('Export developed DXF')
  await action('Unfold sheet')
  expect((await stored()).features[4].hidden).toBe(true)
  await button('Hinge window').dblclick()
  await field('Length').fill('22')
  await button('Accept').click()
  await button(relief).click()
  const flat = await download('Export developed DXF')
  expect(flat).not.toBe(before)
  await action('Refold sheet')
  const updated = await stored()
  expect(updated.features).toHaveLength(5)
  expect(updated.features[4].hidden).toBe(false)
  await page.keyboard.press('Control+z')
  expect((await stored()).features[4].hidden).toBe(true)
  await page.keyboard.press('Control+Shift+z')
  expect(await stored()).toEqual(updated)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await button(relief).click()
  expect(await download('Export developed DXF')).toBe(flat)
  const csv = await download('Export bend table CSV')
  const [header, row] = csv
    .trim()
    .split('\r\n')
    .map((line) => line.split(','))
  expect(Number(row[header.indexOf('Net bend length mm')])).toBe(46)
  await button('Hinge window').dblclick()
  await field('Width').fill('4')
  await expect(page.locator('#error')).toContainText('complete bend')
  await page.keyboard.press('Escape')
  expect(await stored()).toEqual(updated)
})
