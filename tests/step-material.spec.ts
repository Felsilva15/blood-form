import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('offline STEP carriage keeps product materials through both import routes and native reopen', async ({
  page,
}) => {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(gallery.read(320, 3)))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const choose = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const stored = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  const [download] = await Promise.all([page.waitForEvent('download'), choose('Export STEP assembly')])
  const bytes = await readFile(await download.path())
  const part = { name: 'Truck.step', mimeType: 'model/step', buffer: bytes }
  await page.locator('#open').setInputFiles(part)
  const rows = page.locator('#tree .row')
  await expect(rows).toHaveCount(7)
  expect((await stored()).components!.map((c) => c.material)).toEqual(['Aluminum', 'Steel', 'Brass'])
  await button('Bill of materials').click()
  await expect(page.locator('#inspect')).toContainText('Roller4MaterialBrass')
  const open = async (buffer: Buffer) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose('Open STEP assembly')])
    await chooser.setFiles({ ...part, buffer })
  }
  await open(bytes)
  await expect(rows).toHaveCount(3)
  const tree = await stored()
  expect(tree.components![1].material).toBe('Steel')
  expect(tree.components![1].components![1].material).toBe('Brass')
  const broken = bytes.toString().replace('DATA;', "DATA;#99777=MATERIAL_DESIGNATION('Brass',#7);")
  await open(Buffer.from(broken))
  await expect(page.locator('#toast')).toContainText('STEP assembly')
  expect(await stored()).toEqual(tree)
  const [native] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, readProject(await readFile(await native.path(), 'utf8')))
  await button('Truck <2>').click()
  await choose('Open subassembly')
  await button('Roller <2>').click()
  await choose('Open component in Part Studio')
  const swatch = page.locator('#details [data-menu=material]')
  await expect(swatch).toContainText('Brass')
  await swatch.click()
  await page.keyboard.press('Escape')
  expect((await stored()).material).toBe('Brass')
  await swatch.click()
  await page.locator('#menu [data-choice=material1]').click()
  expect((await stored()).material).toBe('Steel')
  await page.keyboard.press('Control+z')
  expect((await stored()).material).toBe('Brass')
  await page.keyboard.press('Control+Shift+z')
  expect((await stored()).material).toBe('Steel')
})
