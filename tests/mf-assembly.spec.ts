import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('offline 3MF exchange keeps repeated stands editable and rejects a truncated file without losing edits', async ({
  page,
}) => {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const stand = readProject(new TextDecoder().decode(gallery.read(465, 3)))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, stand)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const choose = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const stored = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const first = await stored()
  const [file] = await Promise.all([page.waitForEvent('download'), choose('Export 3MF assembly')])
  expect(await stored()).toEqual(first)
  const bytes = await readFile(await file.path())
  const load = (buffer: Buffer) =>
    page.locator('#open').setInputFiles({ name: 'Stand.3mf', mimeType: 'model/3mf', buffer })
  await load(bytes)
  const rows = page.locator('#tree .row')
  await expect(rows).toHaveText(['L & R towers <1>', 'L & R towers <2>'])
  await expect
    .poll(async () => readProject(await stored()).components![0].components![0].features[0].name)
    .toBe('Imported sketch')
  await button('L & R towers <1>').click()
  await choose('Open subassembly')
  await expect(rows).toHaveText(['Gauge block <1>', 'Gauge shoe <2>'])
  await button('Gauge block <1>').click()
  await choose('Open component in Part Studio')
  const initial = await stored()
  await rows.last().dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('3')
  await page.keyboard.press('Escape')
  expect(await stored()).toEqual(initial)
  await rows.last().dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('6')
  await button('Accept').click()
  await page.keyboard.press('Control+z')
  expect(readProject(await stored()).features.at(-1)!.depth).toBe(4)
  await page.keyboard.press('Control+Shift+z')
  await page.reload()
  expect(readProject(await stored()).features.at(-1)!.depth).toBe(6)
  const unchanged = await stored()
  await load(bytes.subarray(0, -30))
  await expect(page.locator('#toast')).toContainText('3MF')
  expect(await stored()).toEqual(unchanged)
  const [project] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  expect(readProject(await readFile(await project.path(), 'utf8')).features.at(-1)!.depth).toBe(6)
})
