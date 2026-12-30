import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('Equation curve previews, persists, exports and drives a sweep in the offline workbench', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Equation rail',
    features: [feature({ name: 'Wire', sketch: true, width: 2, length: 2 })],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const choose = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click({ timeout: 4000 })
  }
  const field = (name: string) => page.getByLabel(name, { exact: true })
  const doc = async () =>
    readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  await choose('Equation curve')
  await expect(field('X(t)')).toHaveValue('60*t')
  await field('X(t)').fill('bad(t)')
  await expect(button('Accept')).toBeDisabled()
  await field('X(t)').fill('40*t')
  await field('Y(t)').fill('5*sin(180*t)')
  await field('Z(t)').fill('t*t*6')
  await field('End t').fill('0')
  await expect(button('Accept')).toBeDisabled()
  await field('End t').fill('1')
  await button('Accept').click()
  await expect(page.locator('.datum.construction path')).toHaveCount(1)
  await button('Equation curve 1').click()
  const grab = page.waitForEvent('download')
  await choose('Export curve DXF')
  const data = await readFile(await (await grab).path(), 'utf8')
  expect(data).toContain('AcDb3dPolyline')
  expect(data).toContain('\n30\n6.0\n70\n32')
  await button('Wire').click()
  await choose('Sweep on curve')
  await expect(field('Guide curve')).toHaveValue('2')
  await button('Accept').click()
  expect((await doc()).features[2]).toMatchObject({ form: 4, profile: 1, reference_c: 2 })
  await page.reload()
  await button('Equation curve 1').dblclick()
  await expect(field('Z(t)')).toHaveValue('t*t*6')
  await field('X(t)').fill('45*t')
  await button('Reverse').click()
  await button('Accept').click()
  expect((await doc()).features[1]).toMatchObject({
    datum: 62,
    equation_x: '45*t',
    equation_y: '5*sin(180*t)',
    reverse: true,
  })
  await expect(page.locator('.row.failed')).toHaveCount(0)
})
