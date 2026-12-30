import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('exchange a rational IGES sheet and edit its trim offline', async ({ page }) => {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const engine = await startEngine(wasm)
  const gallery = await galleryKernel(wasm)
  const doc = readProject(new TextDecoder().decode(gallery.read(464, 3)))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const choose = async (name: string) => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const sheet = button('Imported surface')
  await sheet.click()
  const [file] = await Promise.all([page.waitForEvent('download'), choose('Export surface IGES')])
  await page
    .locator('#open')
    .setInputFiles({ name: 'Hood.iges', mimeType: 'model/iges', buffer: await readFile(await file.path()) })
  await sheet.click()
  const stored = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const before = await stored()
  await choose('Trim UV boundary')
  await page.getByLabel('UV loops').fill('0,0 1,0 1,1 0,1')
  await button('Cancel').click()
  expect(await stored()).toEqual(before)
  await choose('Trim UV boundary')
  await page.getByLabel('UV loops').fill('0,0 1,0 1,1 0,1\n0.25,0.25 0.5,0.75 0.75,0.25')
  await button('Update trim').click()
  await page.keyboard.press('Control+z')
  expect(readProject(await stored()).features[0].trim_wires![1]).toHaveLength(4)
  await page.keyboard.press('Control+Shift+z')
  const [native] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  expect(readProject(await readFile(await native.path(), 'utf8')).features[0].trim_wires![1]).toHaveLength(3)
  await page.reload()
  await sheet.click()
  const [edited] = await Promise.all([page.waitForEvent('download'), choose('Export surface IGES')])
  const saved = readProject(engine.importIges(await readFile(await edited.path())))
  expect(saved.features[0].trim_wires?.[1]).toHaveLength(3)
  expect(saved.features[0].control_net?.weights?.[1]).toBeCloseTo(Math.SQRT1_2, 10)
})
