import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { feature, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

test('Open imports an STL box offline, keeps a depth edit after an invalid selection and saves a project', async ({
  page,
}) => {
  const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const box = engine.build([feature({ width: 40, length: 20, depth: 5 })])!
  const bytes = engine.stl(box)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const picker = page.locator('#open')
  await expect(picker).toHaveAttribute('accept', /\.stl/)
  const pick = (d: Uint8Array) =>
    picker.setInputFiles({ name: 'box.STL', mimeType: 'model/stl', buffer: Buffer.from(d) })
  await pick(bytes)
  await expect(page.locator('#doc-name')).toHaveText('Imported mesh')
  const rows = page.locator('#tree .row')
  await expect(rows).toHaveCount(2)
  await rows.last().dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('12')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await pick(bytes.slice(0, -1))
  await expect(page.locator('#toast')).toContainText('STL')
  await page.reload()
  await expect(rows).toHaveCount(2)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = readProject(await readFile(await file.path(), 'utf8'))
  expect(saved.features[1].depth).toBe(12)
  expect(engine.build(saved.features)!.volume).toBeCloseTo(9600, 6)
})
