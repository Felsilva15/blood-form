import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('Insert from file retries a broken STEP and embeds only the accepted placement offline', async ({
  page,
}) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const plate = cad.build([feature({ width: 40, length: 20, depth: 5 })])!
  const bytes = cad.step(plate)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, { ...empty(), name: 'Fixture', start_in_assembly: true })
  const saved = (): Promise<Project> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
  const before = await saved()
  const rows = page.locator('#tree .row')
  const insert = page.getByRole('button', { name: 'Insert', exact: true })
  const fromFile = page.locator('#properties [data-act=pick-file]')
  const offset = page.getByRole('spinbutton', { name: 'X offset', exact: true })
  const pick = async (data: Uint8Array) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), fromFile.click()])
    expect(await chooser.element().getAttribute('id')).toBe('insert-model')
    await chooser.setFiles({ name: 'Guide plate.STP', mimeType: 'model/step', buffer: Buffer.from(data) })
  }

  await insert.click()
  await expect(fromFile).toHaveAccessibleName('From file…')
  await pick(bytes.slice(0, -120))
  await expect(page.locator('#toast')).toContainText('STEP')
  await expect(fromFile).toBeVisible()
  expect(await saved()).toEqual(before)

  await pick(bytes)
  await offset.fill('15')
  await page.keyboard.press('Escape')
  await expect(rows).toHaveCount(0)
  expect(await saved()).toEqual(before)

  await insert.click()
  await pick(bytes)
  await offset.fill('32')
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(rows).toHaveText(['Guide plate <1>'])
  const doc = await saved()
  expect(doc.name).toBe('Fixture')
  expect(doc.features).toEqual([])
  expect(doc.components?.map((part) => part.name)).toEqual(['Guide plate'])
  expect(doc.instances).toMatchObject([{ component: 1, x: 32 }])
  expect(cad.build(doc.features, doc.instances, doc.components)!.volume).toBeCloseTo(plate.volume, 5)

  await page.locator('header [data-act=undo]').click()
  await expect(rows).toHaveCount(0)
  expect(await saved()).toEqual(before)
  await page.locator('header [data-act=redo]').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Fixture')
  await expect(rows).toHaveText(['Guide plate <1>'])
  expect(await saved()).toEqual(doc)
})

test('assembly file placement refuses oversized subassemblies without occupying a component slot', async ({
  page,
}) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const body = feature({ width: 8, length: 12, depth: 3 })
  const placement = { x: 0, y: 0, z: 0, angle: 0 }
  const part = { ...empty(), name: 'Tab', features: [body] }
  const root = { ...part, name: 'Carrier', instances: [placement], start_in_assembly: true }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, root)
  const before = await page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  await page.getByRole('button', { name: 'Insert', exact: true }).click()
  const input = page.locator('#insert-model')
  const subassembly = (count: number) => ({
    ...part,
    instances: Array.from({ length: count }, (_, i) => ({ ...placement, x: 12 * (i + 1) })),
  })
  await input.setInputFiles({
    name: 'Too many.bloodform',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(subassembly(32))),
  })
  await expect(page.locator('#toast')).toBeVisible()
  await expect(page.locator('#properties [data-act=pick-file]')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('bloodform:document:1'))).toBe(before)
  const pair = cad.assemblyStep(subassembly(2))
  await input.setInputFiles({ name: 'Jaw pair.step', mimeType: 'model/step', buffer: Buffer.from(pair) })
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(2)
  const doc: Project = await page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
  expect(doc.components).toHaveLength(1)
  expect(doc.components![0].name).toBe('Jaw pair')
  expect(doc.components![0].instances).toHaveLength(2)
  expect(cad.build(doc.features, doc.instances, doc.components)!.volume).toBeCloseTo(3 * 8 * 12 * 3)
})
