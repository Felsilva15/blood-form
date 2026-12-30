import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

test('edit a closed internal pocket offline and preserve the void after an invalid import', async ({
  page,
}) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const box = feature({ width: 40, length: 30, depth: 20 })
  const cut = feature({ width: 12, length: 8, depth: 6, x: 3, z: 15, cut: true })
  const src = new TextDecoder().decode(cad.step(cad.build([box, cut])!))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const pick = (data: string) =>
    page
      .locator('#open')
      .setInputFiles({ name: 'Fixture.step', mimeType: 'model/step', buffer: Buffer.from(data) })
  await pick(src)
  await page.getByRole('button', { name: 'Pocket 2', exact: true }).dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('7')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await pick(src.replace(/(ORIENTED_CLOSED_SHELL\(.*?,)\.F\./, '$1.T.'))
  await expect(page.locator('#toast')).toContainText('STEP')
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[1].depth).toBe(7)
  const result = cad.build(doc.features)!
  expect(result.volume).toBeCloseTo(40 * 30 * 20 - 12 * 8 * 7, 6)
  expect(result.topology.shells).toBe(2)
})
