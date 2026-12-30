import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { feature, readProject, type Project } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

test('Open STEP enters Assemble offline and keeps component edits through save, reload and reopen', async ({
  page,
}) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  const bytes = cad.step(
    cad.build(
      [feature({ width: 40, length: 20, depth: 5 })],
      [origin, { ...origin, x: 44, component: 1, angle_y: 35 }],
      [
        {
          name: 'Guide',
          material: 'Steel',
          features: [feature({ shape: 8, width: 18, length: 6, depth: 12 })],
        },
      ],
    )!,
  )
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const pick = (buffer: Uint8Array, name = 'fixture.STEP') =>
    page.locator('#open').setInputFiles({
      name,
      mimeType: name.endsWith('.bloodform') ? 'application/json' : 'model/step',
      buffer: Buffer.from(buffer),
    })
  const saved = (): Promise<Project> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const search = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  const rows = page.locator('#tree .row')
  const labels = ['Component 1 <1>', 'Component 2 <2>']
  await pick(bytes)
  await expect(page.locator('#doc-name')).toHaveText('Imported assembly')
  await expect(rows).toHaveText(labels)
  const before = await saved()
  await button(labels[0]).click()
  await search('Open component in Part Studio')
  await expect(page.locator('#doc-name')).toHaveText('Component 1')
  await rows.last().dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('12')
  await button('Accept').click()
  await page.getByRole('tab', { name: 'Imported assembly', exact: true }).click()
  await button(labels[0]).click()
  await search('Update component from tab')
  const select = page.getByRole('combobox', { name: 'Source part' })
  const label = await select
    .locator('option')
    .filter({ hasText: /^Component 1 · Tab / })
    .innerText()
  await select.selectOption({ label })
  await button('Update all').click()
  const edited = await saved()
  expect(edited.components![0].features.at(-1)!.depth).toBe(12)
  expect(edited.components![1]).toEqual(before.components![1])
  expect(edited.instances).toEqual(before.instances)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const data = await readFile(await file.path())
  expect(readProject(data.toString()).start_in_assembly).toBe(true)
  await pick(bytes.slice(0, -100))
  await expect(page.locator('#toast')).toContainText('STEP')
  expect(await saved()).toEqual(edited)
  await page.reload()
  await expect(rows).toHaveText(labels)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await pick(data, 'Edited.bloodform')
  await expect(rows).toHaveText(labels)
  expect((await saved()).components).toEqual(edited.components)
})
