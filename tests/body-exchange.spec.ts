import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('offline Export body respects the selected feature and opens only the intended plate', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(gallery.read(443, 3)))
  doc.material = 'Graphite'
  await openProject(page, doc)
  const read = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const body = dialog.getByLabel('Body', { exact: true })
  const search = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
    await expect(dialog).toBeVisible()
  }
  await button('Upper slot').click()
  const before = await read()
  await search('Export body')
  await expect(body).toHaveValue('70')
  await expect(body).toContainText('Upper plate')
  await body.selectOption('30')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  expect(await read()).toEqual(before)
  await search('Export body')
  await expect(body).toHaveValue('70')
  const [picked] = await Promise.all([page.waitForEvent('download'), button('Download').click()])
  expect(picked.suggestedFilename()).toBe('Selective tooling plates - Body 70.step')
  const bytes = await readFile(await picked.path())
  expect(bytes.toString()).toContain("MANIFOLD_SOLID_BREP('Upper plate',")
  expect(bytes.toString()).not.toContain('Lower plate')
  await search('Export body')
  await body.selectOption('30')
  await dialog.getByLabel('Format').selectOption('stl')
  const [stl] = await Promise.all([page.waitForEvent('download'), button('Download').click()])
  expect(stl.suggestedFilename()).toContain('Body 30.stl')
  const mesh = await readFile(await stl.path())
  expect(mesh.byteLength).toBe(84 + 50 * mesh.readUInt32LE(80))
  expect(await read()).toEqual(before)
  await button('File').click()
  await button('Export').click()
  const [all] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#menu button').filter({ hasText: 'Solid as STEP' }).click(),
  ])
  const open = async (buffer: Buffer) =>
    page.locator('#open').setInputFiles({ name: 'Selected.STEP', mimeType: 'model/step', buffer })
  await open(bytes)
  await expect(page.locator('#tree .row')).toHaveCount(4)
  // Both histories have four rows. Wait for the asynchronous file read to replace the project.
  await expect.poll(async () => (await read()).features.filter((x) => x.body_id).map((x) => x.body_id)).toEqual([70])
  expect((await read()).material).toBe('Graphite')
  await search('Body targets')
  await expect(dialog.locator('.stat b')).toHaveText(['4,608.0000 mm³'])
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await open(await readFile(await all.path()))
  await expect(page.locator('#tree .row')).toHaveCount(6)
  expect((await read()).material).toBe('Graphite')
  await button('Lower plate').dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('8')
  await button('Accept').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await search('Body targets')
  await expect(dialog.locator('.stat b')).toHaveText(['6,400.0000 mm³', '4,608.0000 mm³'])
})
