import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('the profile menu exports an ellipse and both tube rims and blocks a sphere', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  for (const [shape, name] of [
    [5, 'Oval stock'],
    [8, 'Thin tube'],
    [7, 'Ball'],
  ] as const) {
    const row = feature({ shape, name, width: 24, length: 16 })
    await openProject(page, { ...empty(), name, features: [row] })
    await page.locator('#tree .row').first().click()
    await button('File').click()
    await button('Export').click()
    const profile = page.locator('#menu button').filter({ hasText: 'Selected profile' })
    if (shape === 7) {
      await expect(profile).toBeDisabled()
      break
    }
    const pending = page.waitForEvent('download')
    await profile.click()
    const file = await pending
    const text = await readFile(await file.path(), 'utf8')
    if (shape === 5) expect(text).toContain('AcDbEllipse')
    else expect(text.match(/AcDbCircle/g)).toHaveLength(2)
  }
})
