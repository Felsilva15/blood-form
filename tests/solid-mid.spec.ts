import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stored = async (page: Page) =>
  readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))

async function choose(page: Page, name: string) {
  await button(page, 'Search commands').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}

async function plate(page: Page, pocket = false) {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Shear panel',
    features: [
      feature({ name: 'Skin', width: 100, length: 60, depth: 6 }),
      feature({ name: 'Window', cut: true, width: 16, length: 24, x: -24, through: !pocket, z: 6, depth: 3 }),
    ],
  })
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
}

async function pick(page: Page) {
  const r = (await page.locator('#work').boundingBox())!
  await page.mouse.click(r.x + r.width / 2 + 55, r.y + r.height / 2 + 17)
}

test('solid midsurface picks one skin, locks its opposite and reopens as an editable sheet', async ({
  page,
}) => {
  await plate(page)
  await expect(page.locator('#tools')).not.toContainText('Extract midsurface')
  await choose(page, 'Extract midsurface')
  await expect(page.locator('#toast')).toContainText('planar face')
  await pick(page)
  await choose(page, 'Extract midsurface')
  const targets = page.getByRole('combobox', { name: 'Targets' })
  const face = page.getByRole('combobox', { name: 'Target face' })
  await expect(face).toHaveValue('1.1')
  await targets.selectOption({ label: 'Add face' })
  await face.selectOption('1.12')
  await expect(button(page, 'Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('opposite planar faces')
  await face.selectOption('1.2')
  await expect(button(page, 'Accept')).toBeEnabled()
  await button(page, 'Reverse normal').click()
  await button(page, 'Accept').click()
  expect((await stored(page)).features[2]).toMatchObject({
    datum: 63,
    reverse: true,
    opening_faces: [
      { reference: 1, face: 1 },
      { reference: 1, face: 2 },
    ],
  })
  await page.reload()
  await button(page, 'Plate midsurface 1').dblclick()
  await expect(face).toHaveValue('1.1')
  await expect(targets.locator('option')).toHaveCount(2)
  await targets.selectOption('1')
  await face.selectOption('remove')
  await button(page, 'Accept').click()
  expect((await stored(page)).features[2].opening_faces).toHaveLength(1)
  await button(page, 'Plate midsurface 1').click()
  const download = page.waitForEvent('download')
  await choose(page, 'Export surface STEP')
  const data = await readFile(await (await download).path(), 'utf8')
  expect(data.match(/=OPEN_SHELL\(/g)).toHaveLength(1)
  expect(data.match(/=EDGE_LOOP\(/g)).toHaveLength(2)
  expect(data).not.toContain('CLOSED_SHELL')
  await button(page, 'Plate midsurface 1').click()
  await choose(page, 'Untrim surface')
  await button(page, 'Accept').click()
  expect((await stored(page)).features[3]).toMatchObject({ datum: 49, profiles: [3] })
})

test('a blind pocket blocks extraction and cancellation preserves the solid', async ({ page }) => {
  await plate(page, true)
  const before = await stored(page)
  await pick(page)
  await choose(page, 'Extract midsurface')
  await expect(button(page, 'Accept')).toBeDisabled()
  await expect(page.locator('#error')).toContainText('blind pockets')
  await page.keyboard.press('Escape')
  expect(await stored(page)).toEqual(before)
})
