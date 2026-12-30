import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const current = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
test('combine independently opened sources, change placement, undo and reopen the saved tool offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const part = (name: string, width: number) => ({
    ...empty(),
    name,
    features: [feature({ name: 'Block', width, length: 10, depth: 5 })],
  })
  await openProject(page, part('End mill', 6))
  await openProject(page, part('Key', 8))
  await openProject(page, part('Target', 20))
  const combine = () => search(page, 'Combine parts')
  const picker = page.getByLabel('Tool part', { exact: true })
  const accept = button(page, 'Accept')
  await combine()
  await expect(picker.locator('option:checked')).toHaveText('End mill · saved')
  await page.keyboard.press('Escape')
  expect((await current(page)).features).toHaveLength(1)
  await combine()
  await picker.selectOption('1')
  await button(page, 'Intersect').click()
  await expect(page.locator('#details')).toContainText('0.4 cm³')
  const x = page.getByRole('spinbutton', { name: 'Move X', exact: true })
  await x.fill('100')
  await expect(accept).toBeDisabled()
  await x.fill('8')
  await expect(accept).toBeEnabled()
  await expect(page.locator('#details')).toContainText('0.3 cm³')
  await button(page, 'Cut').click()
  await accept.click()
  await expect(page.locator('#details')).toContainText('0.7 cm³')
  await page.keyboard.press('Control+z')
  await expect(page.locator('#details')).toContainText('1 cm³')
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('#details')).toContainText('0.7 cm³')
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[1].operand?.name).toBe('Key')
  expect(doc.features[1].x).toBe(8)
  await button(page, 'Combine parts 1').click()
  await search(page, 'Open tool in Part Studio')
  await button(page, 'Rename project').click()
  await page.locator('dialog[open] input').fill('Tool copy')
  await page.locator('dialog[open] input').press('Enter')
  await expect(page.getByRole('tab', { name: 'Key', exact: true })).toHaveCount(1)
  await expect(page.locator('#doc-name')).toHaveText('Tool copy')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, doc)
  await expect(page.locator('#details')).toContainText('0.7 cm³')
  await button(page, 'Combine parts 1').click()
  await search(page, 'Open tool in Part Studio')
  await expect(page.locator('#doc-name')).toHaveText('Key')
  expect((await current(page)).features).toEqual(part('Key', 8).features)
})

test('finish a round seam, reject oversizing, reopen and change each end independently', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const drum = (name: string) => ({
    ...empty(),
    name,
    features: [feature({ name: 'Drum', shape: 1, width: 20, depth: 12 })],
  })
  await openProject(page, drum('Cutter'))
  await openProject(page, drum('Receiver'))
  await search(page, 'Combine parts')
  const input = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await input('Move X').fill('10')
  await button(page, 'Intersect').click()
  const finish = page.getByLabel('Seam finish', { exact: true })
  await finish.selectOption({ label: 'Fillet' })
  await input('Radius').fill('6')
  await expect(button(page, 'Accept')).toBeDisabled()
  await input('Radius').fill('2')
  await button(page, 'Accept').click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[1]).toMatchObject({ seam_kind: 1, seam_size: 2 })
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, doc)
  await button(page, 'Combine parts 1').dblclick()
  await expect(finish).toHaveValue('1')
  await finish.selectOption({ label: 'Independent chamfers' })
  await input('Opposite setback').fill('0')
  await button(page, 'Accept').click()
  expect((await current(page)).features[1]).toMatchObject({ seam_kind: 2, seam_size: 2, seam_opposite: 0 })
  await button(page, 'Combine parts 1').dblclick()
  await finish.selectOption({ label: 'Sharp' })
  await button(page, 'Accept').click()
  const sharp = (await current(page)).features[1]
  for (const key of ['seam_kind', 'seam_size', 'seam_opposite']) expect(sharp).not.toHaveProperty(key)
  await page.keyboard.press('Control+z')
  expect((await current(page)).features[1].seam_opposite).toBe(0)
})
