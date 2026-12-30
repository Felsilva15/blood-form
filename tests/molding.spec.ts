import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { openProject } from './open-project.ts'
import { extrusion } from './fixtures.ts'
import { pickPoint } from './fixture-picks.ts'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
async function search(page: Page, name: string) {
  await button(page, 'Search commands').click()
  await page.getByPlaceholder('Search tools…').fill(name)
  await button(page, name).click()
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
})
test('a plastic rule drives the boss, and local values remain available after detaching', async ({
  page,
}) => {
  await search(page, 'Molded boss')
  await expect(page.locator('#toast')).toContainText('one planar face')
  await search(page, 'Plastic rule')
  await field(page, 'Wall thickness').fill('2.5')
  await field(page, 'Draft').fill('2')
  await button(page, 'Accept').click()
  await expect(page.locator('#tree .row').last()).toContainText('Plastic rule 1')
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await search(page, 'Molded boss')
  const link = page.getByRole('combobox', { name: 'Plastic rule' })
  await expect(link).toHaveValue('3')
  await expect(field(page, 'Wall thickness')).toHaveCount(0)
  await field(page, 'Pilot diameter').fill('5')
  await field(page, 'Height').fill('12')
  await button(page, 'Accept').click()
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  const save = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    return readProject(await readFile(await file.path(), 'utf8'))
  }
  const before = await save()
  const e = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  expect(before.features.at(-1)).toMatchObject({
    reference: 2,
    face: 1,
    reference_b: 3,
    shell_kind: 27,
    width: 5,
  })
  const v = e.build(before.features)!.volume
  await page.locator('#tree .row').nth(2).dblclick()
  await field(page, 'Wall thickness').fill('0.2')
  await expect(button(page, 'Accept')).toBeDisabled()
  await field(page, 'Wall thickness').fill('1.5')
  await button(page, 'Accept').click()
  expect(e.build((await save()).features)!.volume).toBeLessThan(v)
  await page.locator('#tree .row').last().dblclick()
  await link.selectOption('0')
  await field(page, 'Wall thickness').fill('3')
  await button(page, 'Accept').click()
  expect(e.build((await save()).features)!.volume).toBeGreaterThan(v)
})
for (const [name, key] of [
  ['Locating lip', 'Length'],
  ['Lip groove', 'Lip length'],
  ['Snap fit', 'Undercut'],
  ['Rest pad', 'Length'],
]) {
  test(name + ' uses the existing support picker, editor and undo history', async ({ page }) => {
    await page.mouse.click(...(await pickPoint(page, 'topFace')))
    await search(page, name)
    await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
    await field(page, 'Face Y').fill('80')
    await expect(button(page, 'Accept')).toBeDisabled()
    await field(page, 'Face Y').fill('1')
    await field(page, key).fill(name === 'Snap fit' ? '1.8' : '14')
    await field(page, 'Direction').fill('12')
    await button(page, 'Accept').click()
    await expect(page.locator('#tree .row').last()).toContainText(name + ' 1')
    await page.keyboard.press('Control+z')
    await expect(page.locator('#tree .row')).toHaveCount(2)
    await page.keyboard.press('Control+Shift+z')
    await expect(page.locator('#tree .row')).toHaveCount(3)
    await page.reload()
    await page.locator('#tree .row').last().dblclick()
    expect(Number(await field(page, 'Direction').inputValue())).toBe(12)
    expect(Number(await field(page, key).inputValue())).toBe(name === 'Snap fit' ? 1.8 : 14)
  })
}
