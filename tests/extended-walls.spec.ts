import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const examples = [
  ['Mitered guide window', 'second_bevel', 20, 2.5],
  ['Graduated pocket corners', 'end_radius', 25, 2.5],
  ['Twin duct tray', 'thickness', 3, 0.75],
  ['Tapered corner stop', 'angle', 80, 20],
  ['Sloped return rail', 'z', 3, 14],
] as const
const projects = new Map<string, Project>()

test.beforeAll(async () => {
  const kernel = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const decoder = new TextDecoder()
  for (let i = kernel.count - 1; i >= 0 && projects.size < examples.length; i--) {
    const { title } = JSON.parse(decoder.decode(kernel.read(i, 0)))
    if (examples.some(([name]) => name === title))
      projects.set(title, readProject(decoder.decode(kernel.read(i, 3))))
  }
  expect(projects.size).toBe(examples.length)
})

for (const [title, key, invalid, valid] of examples) {
  test(title + ' rolls back a rejected edit and reopens a valid edit offline', async ({ page }) => {
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    const initial = projects.get(title)!
    await openProject(page, initial)
    const i = key === 'z' ? 1 : initial.features.length - 1
    const row = page.locator('#tree .row').nth(i)
    const field = page.locator('#properties input[data-key="' + key + '"]')
    const accept = page.getByRole('button', { name: 'Accept', exact: true })
    const saved = async () =>
      readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
    await row.dblclick()
    expect(Number(await field.inputValue())).toBe(initial.features[i][key])
    await field.fill(String(invalid))
    await expect(accept).toBeDisabled()
    await page.keyboard.press('Escape')
    expect((await saved()).features[i][key]).toBe(initial.features[i][key])
    await row.dblclick()
    await field.fill(String(valid))
    await expect(accept).toBeEnabled()
    await accept.click()
    await page.keyboard.press('Control+z')
    expect((await saved()).features[i][key]).toBe(initial.features[i][key])
    await page.keyboard.press('Control+Shift+z')
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    const reopened = readProject(await readFile(await file.path(), 'utf8'))
    expect(reopened.features[i][key]).toBe(valid)
    await page.reload()
    await row.dblclick()
    expect(Number(await field.inputValue())).toBe(valid)
  })
}
