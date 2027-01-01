import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test('add, edit, remove and reopen cylindrical workholding with stable identity and review', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/BloodForm.html').href)
  await expect(page.locator('#loading')).toBeHidden()
  const part = readProject(await readFile('examples/cam/linked-plate.bloodform', 'utf8'))
  await openProject(page, part)
  await switchWorkspace(page, 'Manufacturing')
  const open = () => page.locator('[data-act=cam-manager]').click()
  const act = (name: string) => page.locator('[data-manager="' + name + '"]')
  const field = (name: string) => page.locator('#cam-manager-form [name="fixture.0.' + name + '"]')
  const expand = () => page.locator('#cam-manager-form summary').filter({ hasText: 'Setup ·' }).click()
  const download = async (id: string) => {
    const wait = page.waitForEvent('download')
    await page.locator(id).click()
    return readFile(await (await wait).path(), 'utf8')
  }
  await open()
  await page.locator('#cam-import').setInputFiles('examples/cam/plate.json')
  await expect(act('select:1')).toContainText('Default')
  await expand()
  await expect(act('add-fixture-cylinder')).toBeVisible()
  await act('add-fixture-cylinder').click()
  await act('remove-fixture:0').click()
  await field('role').selectOption('support')
  await field('width').fill('6')
  await act('generate').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  const report = JSON.parse(await download('#cam-download'))
  expect(report.setup.job.fixtures).toEqual([
    { id: 2, role: 'support', shape: 'cylinder', x: 59, y: 14, z: -3, width: 6, length: 6, height: 8 },
  ])
  const sheet = await download('#cam-review-sheet')
  expect(sheet).toContain('Cylinder')
  expect(sheet).toContain('Support')
  expect(sheet).toContain('ID 2')
  await act('save').click()
  await expect(page.locator('#cam-manager-form')).toBeHidden()
  const doc = readProject(await download('header .save'))
  await openProject(page, { ...doc, name: 'Reopened plate' })
  if (!(await page.locator('[data-act=cam-manager]').isVisible()))
    await switchWorkspace(page, 'Manufacturing')
  await open()
  await expand()
  await expect(field('role')).toHaveValue('support')
  await expect(field('width')).toHaveValue(/^6(?:\.0+)?$/)
  await field('x').fill('30')
  await act('generate').click()
  await expect(page.locator('#cam-manager-error')).toContainText('support')
  await expect(page.locator('#cam-download')).toHaveCount(0)
})
