import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('Dome picks a cap, previews both profiles and restores its saved height offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Lens blank',
    features: [feature({ name: 'Seat', shape: 1, width: 44, depth: 8 })],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const start = async () => {
    await page.locator('#find').click()
    await page.getByPlaceholder('Search tools…').fill('Dome')
    await button('Dome').click()
  }
  const height = page.getByRole('spinbutton', { name: 'Height', exact: true })
  const profile = page.getByRole('combobox', { name: 'Dome profile' })
  await start()
  await expect(page.locator('#toast')).toContainText('one exposed planar face')
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  const r = (await page.locator('#work').boundingBox())!
  const pick = () => page.mouse.click(r.x + r.width / 2 + 35, r.y + r.height / 2 + 15)
  await pick()
  await start()
  await expect(page.locator('#properties')).toContainText('Seat · Top face')
  await expect(profile).toHaveValue('0')
  await page.keyboard.press('Escape')
  await expect(page.locator('#tree .row')).toHaveCount(1)
  await pick()
  await start()
  await height.fill('-4')
  await expect(button('Accept')).toBeDisabled()
  await height.fill('12')
  await profile.selectOption('1')
  await button('Accept').click()
  await expect(page.locator('#tree .row').last()).toContainText('Dome 1')
  const saved = await page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  expect(readProject(saved).features[1]).toMatchObject({
    shell_kind: 43,
    thickness: 12,
    open_face: 1,
    face: 1,
    reference: 1,
  })
  await page.reload()
  await page.locator('#tree .row').last().dblclick()
  await expect(profile).toHaveValue('1')
  expect(Number(await height.inputValue())).toBe(12)
  await height.fill('8')
  await button('Accept').click()
  const revised = await page.evaluate(() => localStorage.getItem('bloodform:document:1')!)
  expect(readProject(revised).features[1].thickness).toBe(8)
})
