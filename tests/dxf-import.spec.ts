import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { feature, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))

test('Open imports a DXF into the normal sketch and Extrude workflow offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const open = page.locator('#open')
  await expect(open).toHaveAttribute('accept', /\.dxf/)
  const pick = (d: Uint8Array) =>
    open.setInputFiles({ name: 'clip.DXF', mimeType: 'application/dxf', buffer: Buffer.from(d) })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  const plate = feature({ sketch: true, width: 28, length: 10, angle: 30, x: 20, y: 5 })
  await pick(cad.dxf(plate))
  const tree = page.locator('#tree .row')
  await expect(tree).toHaveCount(1)
  await tree.first().click()
  await button('Extrude').click()
  const depth = page.getByRole('spinbutton', { name: 'Depth', exact: true })
  await expect(depth).toBeVisible()
  await depth.fill('2')
  await button('Accept').click()
  await expect(tree).toHaveCount(2)
  const before = await saved()
  const doc = readProject(before)
  expect(doc.features[1].profile).toBe(1)
  const built = cad.build(doc.features)!
  expect(built.volume).toBeCloseTo(28 * 10 * doc.features[1].depth, 6)
  expect(built.centroid[0]).toBeCloseTo(20)
  expect(built.centroid[1]).toBeCloseTo(5)
  await pick(cad.dxf({ ...plate, nx: 2, dx: 50 }))
  await expect(page.locator('#toast')).toContainText('DXF')
  expect(await saved()).toBe(before)
  await page.reload()
  await expect(tree).toHaveCount(2)
  await pick(cad.dxf(feature({ shape: 1, width: 18, sketch: true })))
  await expect(tree).toHaveCount(1)
  expect(readProject(await saved()).features[0]).toMatchObject({ sketch: true, shape: 1, width: 18 })
})
