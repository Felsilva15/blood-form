import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { extrusion } from './fixtures.ts'
import { pickPoint } from './fixture-picks.ts'

test('Rib uses one selected planar face in search, previews edits and reopens after save', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  async function rib() {
    await button('Search commands').click()
    await page.getByPlaceholder('Search tools…').fill('Rib')
    await button('Rib').click()
  }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, extrusion())
  await rib()
  await expect(page.locator('#toast')).toContainText('one planar face')
  await page.mouse.click(...(await pickPoint(page, 'topFace')))
  await expect(page.locator('#message')).toContainText('Face selected')
  await rib()
  await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
  await field('Length').fill('110')
  await expect(button('Accept')).toBeDisabled()
  await field('Length').fill('30')
  await field('Height').fill('15')
  await field('Thickness').fill('3')
  await field('Direction').fill('20')
  await field('Along').fill('8')
  await field('Offset').fill('2')
  await button('Accept').click()
  await expect(page.locator('#tree .row').last()).toContainText('Rib 1')
  await page.reload()
  await page.locator('#tree .row').last().dblclick()
  await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
  for (const [name, amount] of Object.entries({
    Length: 30,
    Height: 15,
    Thickness: 3,
    Direction: 20,
    Along: 8,
    Offset: 2,
  })) {
    expect(Number(await field(name).inputValue())).toBe(amount)
  }
  await field('Offset').fill('25')
  await expect(button('Accept')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('#tree .row')).toHaveCount(3)
})
