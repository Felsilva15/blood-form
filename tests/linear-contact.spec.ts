import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'
import { motionProject } from './motion-project.ts'

const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})
test('an interference between samples is reported in the workbench and CSV before applying the measured travel limit', async ({
  page,
}) => {
  const doc = await motionProject('Narrow travel stop')
  await openProject(page, doc)
  await search(page, 'Joint sweep')
  await page.getByLabel('Driver', { exact: true }).selectOption('1:1')
  await button(page, 'Run sweep').click()
  const report = page.locator('#sweep-report')
  await expect(report).toContainText('Interference between samples')
  await expect(report).toContainText('17.25')
  await expect(report).toContainText('Instances 1 and 2')
  const csv = page.waitForEvent('download')
  await button(page, 'Export CSV').click()
  expect(await readFile(await (await csv).path(), 'utf8')).toContain(',Between,1,2,96')
  await button(page, 'Done').click()
  expect((await stored(page)).instances).toEqual(doc.instances)
  await search(page, 'Find joint limits')
  await page.getByLabel('Driver', { exact: true }).selectOption('1:1')
  await field(page, 'Samples per side').fill('4')
  await button(page, 'Find limits').click()
  await expect(page.locator('#limits-report')).toContainText('Interference between instances 1 and 2')
  await button(page, 'Apply limits').click()
  expect((await stored(page)).instances[1].travel_max).toBeCloseTo(15.25, 3)
  await page.locator('header [data-act=undo]').click()
  expect((await stored(page)).instances).toEqual(doc.instances)
  await page.locator('header [data-act=redo]').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  expect((await stored(page)).instances[1].travel_max).toBeCloseTo(15.25, 3)
})
test('an existing rocker drives a second loop through cancel, edit, undo, redo and reopening a saved project', async ({
  page,
}) => {
  const doc = await motionProject('Six-bar crosshead')
  doc.instances.length = 4
  await openProject(page, doc)
  await button(page, 'Rocker <4>').click()
  await search(page, 'Slider-crank linkage')
  await expect(field(page, 'Rod length')).toHaveValue('41.00')
  await page.keyboard.press('Escape')
  expect((await stored(page)).instances).toEqual(doc.instances)
  await button(page, 'Rocker <4>').click()
  await search(page, 'Slider-crank linkage')
  await field(page, 'Crank radius').fill('15')
  await field(page, 'Rod length').fill('1')
  await expect(button(page, 'Accept')).toBeDisabled()
  await field(page, 'Rod length').fill('39')
  await field(page, 'Rod offset').fill('9')
  await button(page, 'Accept').click()
  const rows = (await stored(page)).instances
  expect(rows[4]).toMatchObject({ parent: 4, mate: 12, crank_radius: 15, coupler_length: 39 })
  expect(rows[5]).toMatchObject({ parent: 5, mate: 13 })
  await page.locator('header [data-act=undo]').click()
  expect((await stored(page)).instances).toEqual(doc.instances)
  await page.locator('header [data-act=redo]').click()
  expect((await stored(page)).instances).toEqual(rows)
  await button(page, 'Rocker <4>').click()
  await page.locator('#find').click()
  await expect(button(page, 'Dissolve four-bar linkage')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await button(page, 'Revolute · 2 to 1').click()
  await field(page, 'Spin').fill('54')
  await button(page, 'Accept').click()
  const file = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const saved = readProject(await readFile(await (await file).path(), 'utf8'))
  expect(saved.instances[1].spin).toBe(54)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, saved)
  await search(page, 'Joint sweep')
  await expect(page.getByLabel('Driver', { exact: true }).locator('option')).toHaveCount(1)
  await button(page, 'Run sweep').click()
  await expect(page.locator('#sweep-report')).toContainText('Sampled range')
  await button(page, 'Done').click()
  expect((await stored(page)).instances).toEqual(saved.instances)
})
