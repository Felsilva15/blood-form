import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'
import { plateStack } from './large-product-fixture.ts'

test('offline STEP input accepts a large product in both pickers and keeps native project limits', async ({
  page,
}) => {
  const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const step = Buffer.from(engine.assemblyStep(plateStack()))
  expect(step.length).toBeGreaterThan(1_000_000)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const file = { name: 'Sieve.STP', buffer: step, mimeType: 'model/step' }
  const open = page.locator('#open')
  await open.setInputFiles(file)
  await expect(page.locator('#tree .row')).toHaveCount(4)
  const flat = readProject(await saved())
  expect(flat.name).toEqual('Sieve stack')
  expect(flat.components?.map((c) => c.name)).toEqual(['Tray 1', 'Tray 2', 'Tray 3', 'Tray 4'])
  const assembly = page.locator('#open-step-assembly')
  // Give the second file its own product name so this waits for the second import.
  const tree = Buffer.from(engine.assemblyStep({ ...plateStack(), name: 'Tray hierarchy' }))
  await assembly.setInputFiles({ ...file, buffer: tree })
  await expect(page.locator('#doc-name')).toHaveText('Tray hierarchy')
  const before = await saved()
  const hierarchy = readProject(before)
  expect(hierarchy.components?.map((c) => c.name)).toEqual(['Tray 1', 'Tray 2', 'Tray 3', 'Tray 4'])
  await open.setInputFiles({ ...file, name: 'Large.bloodform' })
  await expect(page.locator('#toast')).toContainText('1 MB')
  expect(await saved()).toBe(before)
  await assembly.setInputFiles({ ...file, buffer: Buffer.alloc(3_000_001) })
  await expect(page.locator('#toast')).toContainText('Unable to open this STEP assembly')
  expect(await saved()).toBe(before)
  await assembly.setInputFiles({ ...file, buffer: Buffer.alloc(6_000_001) })
  await expect(page.locator('#toast')).toContainText('6 MB')
  expect(await saved()).toBe(before)
})
