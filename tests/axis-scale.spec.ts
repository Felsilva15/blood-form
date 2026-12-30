import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { empty, feature, readProject } from '../src/project.ts'

test('Scale by axis keeps a linked center and three factors through preview, accept and reload', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Forming block',
    features: [
      feature({ name: 'Blank', width: 40, length: 20, depth: 10 }),
      feature({ name: 'Central point', datum: 3, z: 5 }),
    ],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Scale by axis')
  await button('Scale by axis').click()
  await field('Scale Y').fill('0')
  await expect(button('Accept')).toBeDisabled()
  await field('Scale Y').fill('0.5')
  await field('Scale X').fill('1.5')
  await field('Scale Z').fill('2')
  const pivot = page.getByRole('combobox', { name: 'Scale center' })
  await pivot.selectOption('2')
  await button('Accept').click()
  await expect(page.locator('#details')).toContainText('12 cm³')
  await page.reload()
  await button('Scale by axis 1').dblclick()
  await expect(pivot).toHaveValue('2')
  for (const [key, v] of Object.entries({ X: 1.5, Y: 0.5, Z: 2 }))
    expect(Number(await field('Scale ' + key).inputValue())).toBe(v)
  await pivot.selectOption('0')
  await field('Pivot X').fill('6')
  await button('Accept').click()
  const row = readProject(
    await page.evaluate(() => localStorage.getItem('bloodform:document:1')!),
  ).features.at(-1)
  expect(row).toMatchObject({ transform: 5, dir_x: 1.5, dir_y: 0.5, dir_z: 2, pivot_x: 6, reference: 0 })
})
