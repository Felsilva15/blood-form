import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { feature } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

test('Open reads a STEP prism offline, edits its depth and keeps it when a later import fails', async ({
  page,
}) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const bytes = cad.step(cad.build([feature({ width: 40, length: 20, depth: 5 })])!)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const open = page.locator('#open')
  await expect(open).toHaveAttribute('accept', /\.step,\.stp/)
  const pick = (d: Uint8Array) =>
    open.setInputFiles({ name: 'fixture.STP', mimeType: 'model/step', buffer: Buffer.from(d) })
  await pick(bytes)
  await expect(page.locator('#doc-name')).toHaveText('Imported part')
  await expect(page.locator('#tree .row')).toHaveCount(2)
  await page.locator('#tree .row').last().dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('12')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const before = await saved()
  expect(JSON.parse(before).features[1].depth).toBe(12)
  await pick(bytes.slice(0, -120))
  await expect(page.locator('#toast')).toContainText('STEP')
  expect(await saved()).toEqual(before)
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(2)
  expect(JSON.parse(await saved()).features[1].depth).toBe(12)
})
