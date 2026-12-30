import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('cope the end of a tie, change its support and export the adjusted blank offline', async ({ page }) => {
  const wasm = await readFile(resolve('src/bloodform.wasm'))
  const gallery = await galleryKernel(wasm)
  const engine = await startEngine(wasm)
  const doc = readProject(new TextDecoder().decode(gallery.read(451, 3)))
  doc.features[1].reference_b = 0
  const stored = async () => readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const cope = page.getByRole('combobox', { name: 'Cope end to' })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  await button('Tie').dblclick()
  await cope.selectOption('1')
  await page.getByLabel('Station 2 X', { exact: true }).fill('-10')
  await expect(button('Accept')).toBeDisabled()
  await button('Cancel (Esc)').click()
  expect((await stored()).features[1].reference_b).toBe(0)
  await button('Tie').dblclick()
  await cope.selectOption('1')
  await button('Accept').click()
  await page.keyboard.press('Control+z')
  expect((await stored()).features[1].reference_b).toBe(0)
  await page.keyboard.press('Control+Shift+z')
  expect((await stored()).features[1].reference_b).toBe(1)
  await button('Column').dblclick()
  await page.getByRole('spinbutton', { name: 'Wall', exact: true }).fill('3')
  await button('Accept').click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await file.path(), 'utf8'))
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  expect((await stored()).features).toEqual(saved.features)
  await button('Tie').click()
  await button('Search commands').click()
  await page.getByLabel('Search tools').fill('Weldment cut list')
  await button('Weldment cut list').click()
  await expect(page.locator('dialog:visible')).toContainText('End coped to feature 1')
  await expect(page.locator('dialog:visible')).toContainText('28.5')
  const [piece] = await Promise.all([page.waitForEvent('download'), button('Export piece 1 STEP').click()])
  const part = engine.build(readProject(engine.importStep(await readFile(await piece.path()))).features)!
  expect(part.volume).toBeCloseTo(1602, 6)
})
