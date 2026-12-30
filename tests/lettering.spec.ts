import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openProject } from './open-project.ts'
import { pickPoint } from './fixture-picks.ts'
import { extrusion } from './fixtures.ts'

test('Text makes editable raised or recessed lettering without leaving the face tool', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: 'Text', exact: true })
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await button('Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Text')
  await button('Text').click()
  await expect(input).toHaveValue('A1')
  await input.fill('BF!')
  await expect(button('Accept')).toBeDisabled()
  await input.fill('BF-26')
  await button('Recessed').click()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('1')
  await button('Accept').click()
  await expect(button('Text 1')).toBeVisible()
  await page.reload()
  await button('Text 1').dblclick()
  await expect(input).toHaveValue('BF-26')
  await expect(button('Recessed')).toHaveAttribute('aria-pressed', 'true')
  await input.fill('ITF')
  await button('Raised').click()
  await button('Accept').click()
  const doc = await page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
  expect(doc.features.at(-1)).toMatchObject({
    lettering: 'ITF',
    shell_kind: 13,
    cut: false,
    reference: 2,
    face: 1,
  })
})
