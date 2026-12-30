import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('dogbone preview, corner edits, extrusion, exact DXF and undo work offline', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Fixture',
    extrusion_unit: 'mm',
    features: [
      feature({
        name: 'Mortise',
        sketch: true,
        shape: 4,
        width: 40,
        length: 22,
        path: [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 40, y: 22 },
          { x: 0, y: 22 },
        ],
      }),
    ],
  })
  await button('Mortise').click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('dogbone')
  await button('Dogbone relief').click()
  const corner = page.getByLabel('Corner', { exact: true })
  const radius = page.getByRole('spinbutton', { name: 'Cutter radius', exact: true })
  const preview = page.locator('[data-region="1"]')
  const accept = button('Accept')
  await expect(corner).toHaveValue('0')
  await expect(corner.locator('option')).toHaveCount(5)
  await expect(preview).toHaveCount(1)
  const initial = await preview.getAttribute('points')
  await radius.fill('3')
  await expect.poll(() => preview.getAttribute('points')).not.toBe(initial)
  await expect.poll(async () => (await preview.getAttribute('points'))?.trim().split(' ').length).toBe(92)
  const valid = await preview.getAttribute('points')
  await radius.fill('7')
  await expect(accept).toBeDisabled()
  await expect(page.locator('#error')).toContainText('dogbone')
  await expect(preview).toHaveAttribute('points', valid!)
  await radius.fill('3')
  await accept.click()
  await button('Extrude').click()
  await page.locator('[data-key=depth]').fill('6')
  await accept.click()
  const before = await page.locator('#details').innerText()
  await page.reload()
  await button('Dogbone relief 1').click({ button: 'right' })
  const download = page.waitForEvent('download')
  await page.locator('#menu').getByRole('button', { name: 'Export DXF' }).click()
  const file = await readFile(await (await download).path(), 'utf8')
  expect(file.match(/\n42\n/g)).toHaveLength(4)
  await button('Dogbone relief 1').dblclick()
  await expect(radius).toHaveValue('3.00')
  await corner.selectOption('4')
  await radius.fill('2')
  await accept.click()
  await expect.poll(() => page.locator('#details').innerText()).not.toBe(before)
  expect((await saved())[1]).toMatchObject({
    reference: 1,
    guide_edge: 4,
    radius: 2,
    sketch_op: 14,
    path: [],
  })
  await page.locator('header [data-act=undo]').click()
  expect((await saved())[1]).toMatchObject({ guide_edge: 0, radius: 3 })
  await expect.poll(() => page.locator('#details').innerText()).toBe(before)
})
