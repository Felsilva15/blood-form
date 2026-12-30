import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('offline STEP assembly export and import keep shared nested products editable and ordinary Open flat', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const p = { x: 0, y: 0, z: 0, angle: 0 }
  const doc = {
    ...empty(),
    name: 'Instrument rack',
    start_in_assembly: true,
    components: [
      {
        name: 'Gauge',
        material: 'Steel' as const,
        features: [],
        components: [
          {
            name: 'Stem',
            material: 'Brass' as const,
            features: [feature({ width: 14, length: 8, depth: 5 })],
          },
        ],
        instances: [
          { ...p, component: 1 },
          { ...p, x: 20, component: 1 },
        ],
      },
    ],
    instances: [
      { ...p, component: 1, angle_x: 25 },
      { ...p, component: 1, y: 40, angle: 90 },
    ],
  }
  await openProject(page, doc)
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  const search = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await btn(name).click()
  }
  const rows = page.locator('#tree .row')
  await expect(rows).toHaveText(['Gauge <1>', 'Gauge <2>'])
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const before = await saved()
  const [file] = await Promise.all([page.waitForEvent('download'), search('Export STEP assembly')])
  expect(await saved()).toBe(before)
  const bytes = await readFile(await file.path())
  const model = { name: 'Rack.stp', mimeType: 'model/step', buffer: bytes }
  await page.locator('#open').setInputFiles(model)
  await expect(rows).toHaveCount(4)
  const open = async (buffer: Buffer) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), search('Open STEP assembly')])
    await chooser.setFiles({ ...model, buffer })
  }
  await open(bytes)
  await expect(rows).toHaveText(['Gauge <1>', 'Gauge <2>'])
  const imported = readProject(await saved())
  expect(imported.components![0].components![0].name).toBe('Stem')
  expect(imported.instances[0].angle_x).toBeCloseTo(25)
  const [native] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  expect(readProject(await readFile(await native.path(), 'utf8'))).toEqual(imported)
  await btn('Gauge <1>').click()
  await search('Open subassembly')
  await expect(rows).toHaveText(['Stem <1>', 'Stem <2>'])
  await btn('Stem <1>').click()
  await search('Open component in Part Studio')
  await expect(rows.last()).toHaveText('Extrude')
  const unchanged = await saved()
  await open(Buffer.from('invalid'))
  await expect(page.locator('#toast')).toContainText('STEP assembly')
  expect(await saved()).toBe(unchanged)
})
