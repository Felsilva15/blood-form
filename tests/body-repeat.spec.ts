import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('mirror a drilled body and pattern the separate result without losing the original', async ({ page }) => {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const gallery = await galleryKernel(wasm)
  const engine = await startEngine(wasm)
  const doc = readProject(new TextDecoder().decode(gallery.read(460, 3)))
  doc.features.splice(2)
  const stored = async () => readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const command = async (name: string) => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  await command('Mirror body copies')
  await page.getByLabel('Plane offset').fill('-20')
  await button('Apply').click()
  await expect(page.getByRole('dialog').getByRole('alert')).not.toBeEmpty()
  await button('Cancel').click()
  expect((await stored()).features.length).toBe(2)
  await command('Mirror body copies')
  await button('Apply').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await command('Linear body pattern')
  await page.getByLabel('Source body').selectOption('1')
  await page.getByLabel('Direction', { exact: true }).selectOption('Y')
  await page.getByLabel('Pitch', { exact: true }).fill('16')
  await button('Apply').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.keyboard.press('Control+z')
  expect((await stored()).features.length).toBe(3)
  await page.keyboard.press('Control+Shift+z')
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await file.path(), 'utf8'))
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  expect((await stored()).features).toEqual(saved.features)
  const copies = engine.bodyReport(saved.features)
  expect(copies.map((r) => r.id)).toEqual([15, 1, 2, 3])
  expect(copies.map((r) => Math.round(r.centroid.y))).toEqual([0, 0, 16, 32])
  for (const row of copies) expect(row.volume).toBeCloseTo(528)
})

test('a configuration restores the original depth on a linked mirror and pattern after reload', async ({ page }) => {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const gallery = await galleryKernel(wasm)
  const engine = await startEngine(wasm)
  const doc = readProject(new TextDecoder().decode(gallery.read(460, 3)))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const open = async (name: string) => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const volumes = async () => {
    const saved = readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
    return engine.bodyReport(saved.features).map((row) => [row.id, Math.round(row.volume)])
  }
  await open('Part configurations')
  await page.getByLabel('Configuration name').fill('Thin')
  await button('Save configuration').click()
  await open('Parameters')
  await page.getByRole('combobox', { name: 'Feature' }).selectOption('0')
  await page.getByLabel('Expressions').fill('depth = 9')
  await button('Apply').click()
  expect(await volumes()).toEqual([[15, 792], [28, 756], [52, 792]])
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await open('Part configurations')
  await button('Apply Thin').click()
  expect(await volumes()).toEqual([[15, 528], [28, 504], [52, 528]])
})
