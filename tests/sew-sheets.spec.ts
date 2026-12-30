import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
test('sew panels previews a closed solid, rejects duplicate links, and survives reload and undo', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const features = [
    [20, 12, 4],
    [20, 8, 6],
    [12, 8, 10],
  ].flatMap(([width, length, z], support) => [
    feature({ name: 'Outline ' + support, sketch: true, width, length, support }),
    feature({ name: 'Positive ' + support, datum: 21, reference: support * 3 + 1, z }),
    feature({ name: 'Negative ' + support, datum: 21, reference: support * 3 + 1, z: -z }),
  ])
  await openProject(page, { ...empty(), name: 'Box panels', features })
  await button(page, 'Search commands').click()
  await page.getByLabel('Search tools').fill('Sew sheets')
  await button(page, 'Sew sheets').click()
  const accept = button(page, 'Accept')
  await expect(accept).toBeEnabled()
  await page.getByLabel('Panel 2', { exact: true }).selectOption('2')
  await expect(accept).toBeDisabled()
  await page.getByLabel('Panel 2', { exact: true }).selectOption('3')
  await accept.click()
  await expect(page.locator('#details')).toContainText('1.92 cm³')
  await page.keyboard.press('Control+z')
  await expect(button(page, 'Sew sheets 1')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(button(page, 'Sew sheets 1')).toBeVisible()
  await page.reload()
  await button(page, 'Sew sheets 1').dblclick()
  await expect(page.getByLabel('Panel 6', { exact: true })).toHaveValue('9')
  await expect(accept).toBeEnabled()
})
