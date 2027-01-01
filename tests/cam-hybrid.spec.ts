import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test('hybrid finishing edits a CAD selection, reviews both slopes and rejects an invalid window', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, readProject(await readFile('examples/cam/mold.bloodform', 'utf8')))
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  const form = page.locator('#cam-manager-form')
  const action = (key: string) => form.locator('[data-manager="' + key + '"]')
  const field = (name: string) => form.locator('[name="' + name + '"]')
  await field('kind').selectOption('hybrid')
  await action('add').click()
  await action('select:0').click()
  await action('delete').click()
  await expect(field('transition')).toHaveValue(/^45(\.0+)?$/)
  await field('transition').fill('35')
  await field('x').fill('1')
  await field('y').fill('1')
  await field('width').fill('18')
  await field('length').fill('12')
  await action('generate').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  const read = async (id: string) => {
    const pending = page.waitForEvent('download')
    await page.locator(id).click()
    return readFile(await (await pending).path(), 'utf8')
  }
  const report = JSON.parse(await read('#cam-download'))
  expect(report.surface.hybrid.steep).toBeGreaterThan(0)
  expect(report.surface.hybrid.shallow).toBeGreaterThan(0)
  expect(report.setup.job.operations[0]).toMatchObject({
    kind: 'hybrid',
    transition: 35,
    x: 1,
    y: 1,
    width: 18,
    length: 12,
  })
  const sheet = await read('#cam-review-sheet')
  expect(sheet).toContain('Steep lanes')
  expect(sheet).toMatch(/Transition 35(\.0+)?°/)
  await field('width').fill('22')
  await expect(page.locator('#cam-download')).toHaveCount(0)
  await action('generate').click()
  await expect(page.locator('#cam-manager-error')).toContainText('window')
  await expect(page.locator('#cam-canvas')).toHaveCount(0)
})
