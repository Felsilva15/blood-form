import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function choose(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click({ timeout: 3000 })
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

const rows = [
  feature({
    name: 'Line',
    datum: 39,
    rail: [
      { x: 0, y: 0, z: 0 },
      { x: 36, y: 0, z: 0 },
    ],
  }),
  feature({ name: 'Deck', datum: 27, profiles: [1], dir_y: 1, dir_z: 0, depth: 12 }),
  feature({ name: 'Side', datum: 27, profiles: [1], depth: 16 }),
]
for (const name of ['Surface fillet', 'Surface chamfer']) {
  test(name + ' finds the shared edge, cuts both supports and restores the full sheet', async ({ page }) => {
    await openProject(page, { ...empty(), name: 'Corner', features: rows })
    const accept = button(page, 'Accept')
    const field = (label: string) => page.getByLabel(label, { exact: true })
    await choose(page, name)
    await expect(field('First edge')).toHaveValue('4')
    await field('First edge').selectOption('1')
    await expect(accept).toBeDisabled()
    await field('First edge').selectOption('0')
    if (name === 'Surface fillet') {
      await field('Radius').fill('12')
      await expect(accept).toBeDisabled()
      await field('Radius').fill('3')
    } else {
      await field('First setback').fill('3')
      await field('Second setback').fill('4')
    }
    await expect(accept).toBeEnabled()
    await accept.click()
    const f = (await saved(page)).features[3]
    expect(f.profiles).toEqual([2, 3])
    expect(name === 'Surface fillet' ? f.radius : f.width).toBe(3)
    for (const id of ['2', '3']) {
      await choose(page, 'Trim to transition')
      await expect(field('Sheet')).toHaveValue(id)
      await expect(field('Transition')).toHaveValue('4')
      await accept.click()
    }
    await choose(page, 'Untrim surface')
    await expect(field('Sheet')).toHaveValue('6')
    await accept.click()
    await page.reload()
    await expect(page.locator('#tree .row')).toHaveCount(7)
    await button(page, 'Trim to transition 1').click()
    const event = page.waitForEvent('download')
    await choose(page, 'Export surface STEP')
    const text = await readFile(await (await event).path(), 'utf8')
    expect(text.match(/=EDGE_CURVE\(/g)).toHaveLength(4)
    await button(page, name + ' 1').dblclick()
    await expect(field(name === 'Surface fillet' ? 'Radius' : 'First setback')).toHaveValue('3.00')
    await expect(accept).toBeEnabled()
  })
}
