import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readProject } from '../src/project.ts'
import { openProject } from './open-project.ts'
import { extrusion } from './fixtures.ts'
import { pickPoint } from './fixture-picks.ts'

for (const name of ['Hole on face', 'Counterbore', 'Countersink'])
  test(name + ' uses an existing planar selection and reopens for edits', async ({ page }) => {
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    await openProject(page, extrusion())
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
    await page.mouse.click(...(await pickPoint(page, 'topFace')))
    await button('Search commands').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
    await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
    await field('Diameter').fill('5')
    await field('Face X').fill('40')
    await expect(button('Accept')).toBeDisabled()
    await field('Face X').fill('10')
    if (name !== 'Hole on face') await field('Seat diameter').fill('9')
    if (name === 'Counterbore') await field('Seat depth').fill('3')
    if (name === 'Countersink') await field('Included angle').fill('82')
    await button('Blind').click()
    await field('Total depth').fill('15')
    await button('Accept').click()
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    const doc = readProject(await readFile(await download.path(), 'utf8'))
    expect(doc.features[2]).toMatchObject({
      reference: 2,
      face: 1,
      shell_kind: 25,
      width: 5,
      offset_x: 10,
      depth: 15,
      through: false,
    })
    await page.reload()
    await button(name + ' 1').dblclick()
    expect(Number(await field('Total depth').inputValue())).toBe(15)
    await button('Through all').click()
    await button('Accept').click()
    await page.keyboard.press('Control+z')
    await button(name + ' 1').dblclick()
    await expect(field('Total depth')).toBeVisible()
  })
