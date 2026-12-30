import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { feature, empty } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('curve commands share original edge numbers through edit, reload, export and undo', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const command = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  await openProject(page, {
    ...empty(),
    name: 'Lever',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Outline',
        sketch: true,
        shape: 4,
        width: 48,
        length: 20,
        path: [
          { x: 0, y: 0 },
          { x: 48, y: 0 },
          { x: 48, y: 20 },
          { x: 0, y: 20 },
        ],
      }),
    ],
  })
  await button('Outline').click()
  await command('Three-point arc')
  await page.getByLabel('Arc edge', { exact: true }).selectOption('2')
  await field('Arc height').fill('-10')
  await button('Accept').click()
  await button('Three-point arc 1').click()
  await command('Bézier spline')
  const edge = page.getByLabel('Spline edge', { exact: true })
  await expect(edge).toHaveValue('1')
  await expect(edge.locator('option')).toHaveCount(3)
  await expect(edge.locator('option[value="2"]')).toHaveCount(0)
  await field('Start handle').fill('-8')
  await field('End handle').fill('-4')
  await button('Accept').click()
  await button('Bézier spline 1').click()
  await command('Bézier spline')
  await expect(edge).toHaveValue('3')
  await expect(edge.locator('option')).toHaveCount(2)
  await field('Start handle').fill('-4')
  await field('End handle').fill('-8')
  const preview = page.locator('[data-region="3"]')
  await expect.poll(async () => (await preview.getAttribute('points'))?.trim().split(' ').length).toBe(93)
  await button('Accept').click()
  await button('Extrude').click()
  await page.locator('[data-key=depth]').fill('5')
  await button('Accept').click()
  const details = await page.locator('#details').innerText()
  await page.reload()
  await button('Bézier spline 2').click()
  const svg = page.waitForEvent('download')
  await command('Export profile SVG')
  const markup = await readFile(await (await svg).path(), 'utf8')
  expect(markup.match(/ C /g)).toHaveLength(2)
  expect(markup.match(/ A /g)).toHaveLength(1)
  await button('Bézier spline 2').click({ button: 'right' })
  const dxf = page.waitForEvent('download')
  await page.locator('#menu').getByRole('button', { name: 'Export DXF' }).click()
  expect(await readFile(await (await dxf).path(), 'utf8')).toContain('70\n13\n71\n3\n')
  await button('Three-point arc 1').dblclick()
  await field('Arc height').fill('-5')
  await button('Accept').click()
  await expect.poll(() => page.locator('#details').innerText()).not.toBe(details)
  await page.locator('header [data-act=undo]').click()
  await expect.poll(() => page.locator('#details').innerText()).toBe(details)
})
