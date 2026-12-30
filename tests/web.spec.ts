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

test('web adds and removes linked guides, checks draft and reopens the cast plate offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  const p = (x: number, y: number) => ({ x, y, z: 0 })
  await openProject(page, {
    ...empty(),
    name: 'Cast plate',
    features: [
      feature({ name: 'Base', width: 60, length: 40, depth: 5 }),
      feature({ name: 'Seat', datum: 1, z: 5 }),
      feature({ name: 'Tip', datum: 1, z: 15 }),
      feature({ name: 'Post', datum: 39, reference: 2, rail: [p(0, -15), p(0, 15)] }),
      feature({ name: 'Rail', datum: 39, reference: 2, rail: [p(-20, 0), p(20, 0)] }),
    ],
  })
  const input = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const accept = button(page, 'Accept')
  const details = page.locator('#details')
  await button(page, 'Rail').click()
  await search(page, 'Web')
  await expect(details).toContainText('12.8 cm³')
  await input('Draft').fill('15')
  await expect(accept).toBeDisabled()
  await input('Draft').fill('0')
  await expect(accept).toBeEnabled()
  await button(page, 'Add guide').click()
  await expect(details).toContainText('13.36 cm³')
  await page.getByLabel('Wall side', { exact: true }).selectOption('1')
  await page.getByLabel('End reference', { exact: true }).selectOption('3')
  await expect(input('Signed depth')).toHaveCount(0)
  await accept.click()
  await page.keyboard.press('Control+z')
  await expect(details).toContainText('12 cm³')
  await page.keyboard.press('Control+Shift+z')
  await expect(details).toContainText('13.36 cm³')
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await file.path(), 'utf8'))
  expect(doc.features[5]).toMatchObject({ profiles: [5, 4], shell_kind: 47, reference_b: 3, open_face: 1 })
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, doc)
  await expect(details).toContainText('13.36 cm³')
  await button(page, 'Web 1').dblclick()
  await button(page, 'Remove guide 2').click()
  await input('Start setback').fill('5')
  await accept.click()
  await expect(details).toContainText('12.7 cm³')
})
