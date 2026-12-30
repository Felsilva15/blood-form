import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}

test('boundary fill picks cells, replaces a tool and saves both snapshots offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const block = (name: string, width: number, length: number) => ({
    ...empty(),
    name,
    features: [feature({ name: 'Blank', width, length, depth: 10 })],
  })
  await openProject(page, block('Vertical', 4, 24))
  await openProject(page, block('Horizontal', 24, 4))
  await openProject(page, block('Stock', 20, 20))
  const input = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const accept = button(page, 'Accept')
  const details = page.locator('#details')
  await expect(page.locator('#tools')).not.toContainText('Boundary fill')
  await search(page, 'Boundary fill')
  await expect(details).toContainText('0.8 cm³')
  await input('Cell 1 X').fill('-2')
  await expect(accept).toBeDisabled()
  await input('Cell 1 X').fill('-5')
  await input('Cell 1 Y').fill('5')
  await expect(accept).toBeEnabled()
  await expect(details).toContainText('1.6 cm³')
  await page.getByLabel('Tool 3', { exact: true }).selectOption({ label: 'Horizontal · tab 2' })
  await expect(details).toContainText('0.64 cm³')
  await button(page, 'Add cell').click()
  expect(Number(await input('Cell 2 X').inputValue())).toBe(5)
  await expect(details).toContainText('1.28 cm³')
  await input('Cell 2 X').fill('-4')
  await expect(accept).toBeDisabled()
  await input('Cell 2 X').fill('5')
  await button(page, 'Cut').click()
  await expect(details).toContainText('2.72 cm³')
  await button(page, 'New').click()
  await accept.click()
  await expect(details).toContainText('1.28 cm³')
  await page.keyboard.press('Control+z')
  await expect(details).toContainText('4 cm³')
  await page.keyboard.press('Control+Shift+z')
  await expect(details).toContainText('1.28 cm³')
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[1].operand?.name).toBe('Vertical')
  expect(doc.features[1].operand_b?.name).toBe('Horizontal')
  expect(doc.features[1].rail).toHaveLength(2)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, doc)
  await expect(details).toContainText('1.28 cm³')
  await button(page, 'Boundary fill 1').click()
  await search(page, 'Open tool 3 in Part Studio')
  await expect(page.locator('#doc-name')).toHaveText('Horizontal')
  await page.getByRole('tab', { name: 'Stock', exact: true }).click()
  await button(page, 'Boundary fill 1').dblclick()
  await button(page, 'Remove cell 2').click()
  await page.getByLabel('Tool 3', { exact: true }).selectOption('none')
  await input('Tool 2 X').fill('1')
  await accept.click()
  await expect(details).toContainText('1.8 cm³')
  await button(page, 'Boundary fill 1').click()
  await search(page, 'Open tool 2 in Part Studio')
  await expect(page.locator('#doc-name')).toHaveText('Vertical')
})
