import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startQueries } from '../src/queries.ts'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

test('Open an imported sheet, edit its control net, keep the project on invalid STEP and restore trimmed support offline', async ({
  page,
}) => {
  const bytes = await readFile(resolve('src/bloodform.wasm'))
  const q = await startQueries(bytes)
  const engine = await startEngine(bytes)
  const axis = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
  const sheet = {
    u: axis,
    v: axis,
    points: Array.from({ length: 9 }, (_, i) => ({ x: 10 * (i % 3), y: 10 * Math.floor(i / 3), z: 0 })),
  }
  const step = q.surfaceStep(sheet)!
  const open = (buffer: Uint8Array) =>
    page
      .locator('#open')
      .setInputFiles({ name: 'Contour.step', mimeType: 'model/step', buffer: Buffer.from(buffer) })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (label: string) => page.getByLabel(label, { exact: true })
  const choose = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click({ timeout: 3500 })
  }
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const accept = button('Accept')
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await open(step)
  await expect(page.locator('#doc-name')).toHaveText('Imported sheet')
  await button('Imported surface').dblclick()
  await expect(page.locator('#properties')).toContainText('3 × 3 control points')
  await field('Move X').fill('7')
  await accept.click()
  await choose('Edit surface pole')
  await field('U column').selectOption('2')
  await field('V row').selectOption('2')
  await field('Move Z').fill('0')
  await expect(accept).toBeDisabled()
  await field('Weight multiplier').fill('2')
  await field('Move Z').fill('10')
  await accept.click()
  const edited = await saved()
  expect(JSON.parse(edited).features[1]).toMatchObject({ datum: 55, pole_u: 2, pole_v: 2, z: 10, tension: 2 })
  await open(step.slice(0, -24))
  await expect(page.locator('#toast')).toContainText('STEP')
  expect(await saved()).toEqual(edited)
  await page.reload()
  await button('Edit surface pole 1').click()
  const event = page.waitForEvent('download')
  await choose('Export surface STEP')
  const file = await readFile(await (await event).path())
  const [f] = readProject(engine.importStep(file)).features
  expect(f.control_net?.weights?.[4]).toBe(2)
  const { point } = engine.curvature([f], 0, 0.5, 0.5)
  expect(point.x).toBeCloseTo(17)
  expect(point.z).toBeCloseTo(4)
  const uv = (u: number, v: number) => ({ u, v })
  await open(
    q.trimmedStep(sheet, [
      [uv(0, 0), uv(1, 0), uv(1, 1), uv(0, 1)],
      [uv(0.1, 0.1), uv(0.4, 0.5), uv(0.4, 0.1)],
    ]),
  )
  await expect(page.locator('#tree .row')).toHaveCount(1)
  await choose('Untrim surface')
  await accept.click()
  await page.reload()
  await expect(page.locator('#tree .row')).toHaveCount(2)
  const doc = readProject(await saved())
  expect(doc.features[0].trim_wires).toHaveLength(2)
  expect(doc.features[1].datum).toBe(49)
})
