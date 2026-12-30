import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'

test('import, inspect and reopen a trimmed STEP solid with its original panel links', async ({ page }) => {
  const bytes = await readFile(resolve('src/bloodform.wasm'))
  const gallery = await galleryKernel(bytes)
  const engine = await startEngine(bytes)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Window.step', mimeType: 'model/step', buffer: Buffer.from(gallery.read(174, 1)) })
  await expect(button('Sew surfaces')).toBeVisible()
  await expect(page.locator('#tree .row [data-act="visibility"]')).toHaveCount(10)
  await button('Sew surfaces').dblclick()
  const first = page.getByLabel('Panel 1', { exact: true })
  await expect(first).toHaveValue('1')
  await expect(page.getByLabel('Panel 10', { exact: true })).toHaveValue('10')
  await first.selectOption('2')
  await expect(button('Accept')).toBeDisabled()
  await first.selectOption('1')
  await button('Accept').click()
  await page.reload()
  await expect(button('Sew surfaces')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[8].trim_wires).toHaveLength(2)
  const part = engine.build(doc.features)!
  expect(part.analytic!.volume).toBeCloseTo(135, 7)
  const reopened = readProject(engine.importStep(engine.step(part)))
  expect(reopened.features.at(-1)?.profiles).toHaveLength(10)
})
