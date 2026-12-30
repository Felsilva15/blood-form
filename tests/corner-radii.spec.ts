import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openProject } from './open-project.ts'
import { feature, empty } from '../src/project.ts'

test('Corner radii edits an eligible extrusion in the existing inspector and survives reload', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const path = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 10 },
    { x: 0, y: 10 },
  ]
  await openProject(page, {
    ...empty(),
    name: 'Corner test',
    features: [
      feature({ name: 'Outline', sketch: true, shape: 4, width: 20, length: 10, path }),
      feature({ name: 'Bracket', profile: 1, depth: 5 }),
      feature({ name: 'Through cut', width: 2, length: 2, cut: true, through: true }),
    ],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const radius = (i: number) => page.getByRole('spinbutton', { name: 'Corner ' + i, exact: true })
  await button('Bracket').click()
  await button('Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Corner radii')
  await button('Corner radii').click()
  await radius(1).fill('4')
  await radius(4).fill('6')
  await expect(button('Accept')).toBeDisabled()
  await radius(4).fill('3')
  await button('Accept').click()
  await page.reload()
  await button('Bracket').dblclick()
  await expect(radius(1)).toHaveValue(/^4(?:\.0+)?$/)
  await expect(radius(4)).toHaveValue(/^3(?:\.0+)?$/)
  await radius(4).fill('1.5')
  await button('Cancel (Esc)').click()
  const doc = await page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
  expect(doc.features[1].corner_radii).toEqual([4, 0, 0, 3])
  expect(doc.features.length).toBe(3)
  await button('Bracket').dblclick()
  await button('Clear radii').click()
  await expect(radius(1)).toHaveCount(0)
  await button('Accept').click()
  const cleared = await page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
  expect(cleared.features[1].corner_radii).toBeUndefined()
  await button('Through cut').click()
  await button('Search commands').click()
  await page.getByPlaceholder('Search tools…').fill('Corner radii')
  await expect(button('Corner radii')).toHaveCount(0)
})
