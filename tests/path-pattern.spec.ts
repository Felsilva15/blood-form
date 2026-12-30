import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('path pattern stays in the existing history row, reopens and switches back to grid', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await openProject(page, {
    ...empty(),
    name: 'Dial',
    features: [
      feature({ name: 'Pitch circle', sketch: true, shape: 1, width: 40 }),
      feature({ name: 'Index', width: 5, length: 2, depth: 3 }),
    ],
  })
  const run = async () => {
    await button('Index').click()
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill('Pattern on path')
    await button('Pattern on path').click()
  }
  await run()
  await expect(page.getByLabel('Guide sketch')).toHaveValue('1')
  await field('Count').fill('12')
  await field('Path span').fill('0')
  await expect(button('Accept')).toBeDisabled()
  await field('Path span').fill('-75')
  await button('Follow path').click()
  await button('Accept').click()
  expect((await saved())[1]).toMatchObject({
    pattern_guide: 1,
    nx: 12,
    pattern_span: -75,
    pattern_follow: true,
  })
  await expect(page.locator('#tree .row')).toHaveCount(2)
  await page.reload()
  await run()
  await expect(field('Path span')).toHaveValue('-75.00')
  await page.locator('#properties').getByRole('button', { name: 'Grid', exact: true }).click()
  await button('Accept').click()
  expect((await saved())[1]).toMatchObject({
    pattern_guide: 0,
    pattern_span: 100,
    pattern_follow: false,
    nx: 2,
  })
  await page.locator('header [data-act=undo]').click()
  expect((await saved())[1]).toMatchObject({ pattern_guide: 1, nx: 12 })
})

test('open guide patterns retain reversed endpoints and reject wraparound', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  await openProject(page, {
    ...empty(),
    name: 'Open rail',
    features: [
      feature({
        name: 'Half circle',
        datum: 40,
        rail: [
          { x: 20, y: 0, z: 0 },
          { x: 0, y: 20, z: 0 },
          { x: -20, y: 0, z: 0 },
        ],
      }),
      feature({ name: 'Fin', width: 4, length: 2, depth: 6 }),
    ],
  })
  await button('Fin').click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Pattern on path')
  await button('Pattern on path').click()
  await expect(page.getByLabel('Guide sketch')).toHaveValue('1')
  const accept = button('Accept')
  await expect(accept).toBeEnabled()
  await field('Path start').fill('100')
  await expect(accept).toBeDisabled()
  await field('Path span').fill('-100')
  await button('Follow path').click()
  await accept.click()
  await page.reload()
  await button('Fin').dblclick()
  await page.locator('#properties summary').filter({ hasText: 'Pattern' }).click()
  await expect(field('Path start')).toHaveValue('100.00')
  await expect(field('Path span')).toHaveValue('-100.00')
  await expect(accept).toBeEnabled()
})
