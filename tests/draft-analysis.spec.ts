import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { feature, empty } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test('draft analysis follows the selected axis, tolerance and direction without editing the project', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const axis = feature({ name: 'Die pull', datum: 4, dir_z: 1 })
  await openProject(page, {
    ...empty(),
    name: 'Mold',
    features: [
      feature({ name: 'Outline', sketch: true, width: 20, length: 20 }),
      feature({ name: 'Taper', profile: 1, draft: 45, depth: 5 }),
      axis,
      { ...axis, name: 'Inactive', hidden: true },
      feature({ name: 'Marker', datum: 3 }),
    ],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
  const search = async () => {
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill('Draft analysis')
  }
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  await button('Die pull').click()
  const before = await saved()
  await search()
  await expect(button('Draft analysis')).toBeVisible()
  await button('Draft analysis').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Draft analysis' })).toBeVisible()
  const pull = select('Pull direction')
  await expect(pull.locator('option:checked')).toHaveText('Die pull')
  await expect(pull.locator('option')).toHaveCount(4)
  await expect(dialog).toContainText('Faceted')
  await expect(dialog).toContainText(/Positive\s*524\.2641 mm²/)
  await expect(dialog).toContainText(/Negative\s*400\.0000 mm²/)
  const tolerance = page.getByRole('spinbutton', { name: 'Wall tolerance' })
  await tolerance.fill('45')
  await expect(dialog).not.toContainText('524.2641')
  await select('Sense').selectOption('reverse')
  await button('Analyze').click()
  await expect(dialog).toContainText(/Positive\s*400\.0000 mm²/)
  await expect(dialog).toContainText(/Near vertical\s*424\.2641 mm²/)
  await tolerance.fill('90')
  await button('Analyze').click()
  await expect(dialog.getByRole('alert')).toContainText('90')
  await expect(dialog).not.toContainText('424.2641')
  await tolerance.fill('0')
  await pull.selectOption({ label: 'World X' })
  await button('Analyze').click()
  await expect(dialog).toContainText(/Near vertical\s*712\.1320 mm²/)
  await button('Done').click()
  await expect(dialog).toBeHidden()
  expect(await saved()).toEqual(before)
  await switchWorkspace(page, 'Assemble')
  await search()
  await expect(button('Draft analysis')).toHaveCount(0)
})
