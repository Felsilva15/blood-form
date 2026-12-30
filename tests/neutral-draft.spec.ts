import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature, readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('Draft faces uses selected walls, checks the release and replays a neutral datum offline', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Casting',
    features: [
      feature({ name: 'Stock', width: 50, length: 30, depth: 10 }),
      feature({ name: 'Parting line', datum: 1, z: 5 }),
    ],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const choose = async () => {
    await button('Search commands').click()
    await page.getByPlaceholder('Search tools…').fill('Draft faces')
    await button('Draft faces').click()
  }
  await choose()
  await expect(page.locator('#toast')).toContainText('planar walls')
  await page.locator('#cube [data-view=Front]').click()
  await expect(page.locator('#view-name')).toHaveText('Front')
  const r = (await page.locator('#work').boundingBox())!
  await page.mouse.click(r.x + r.width / 2 + 25, r.y + r.height / 2 - 17)
  await choose()
  await field('Draft angle').fill('91')
  await expect(button('Accept')).toBeDisabled()
  await field('Draft angle').fill('12')
  const neutral = page.getByRole('combobox', { name: 'Neutral plane' })
  await neutral.selectOption({ label: 'Parting line' })
  await button('Accept').click()
  await expect(page.locator('#details')).toContainText('15 cm³')
  await page.reload()
  await page.locator('#tree .row').last().dblclick()
  expect(Number(await field('Draft angle').inputValue())).toBe(12)
  await expect(neutral).toHaveValue('2.0')
  await field('Plane offset').fill('-1')
  await button('Accept').click()
  const doc = readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
  expect(doc.features[2]).toMatchObject({
    shell_kind: 46,
    angle: 12,
    reference: 2,
    thickness: -1,
    opening_faces: [{ reference: 1, face: 13 }],
  })
})
