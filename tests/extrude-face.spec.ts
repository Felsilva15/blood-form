import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { pickPoint } from './fixture-picks.ts'
import { extrusion } from './fixtures.ts'
import { openProject } from './open-project.ts'

test('Extrude opens on a selected planar face and carries the face through a new profile, undo and reload', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true })
  const panel = page.locator('#properties')
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!).features)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, { ...extrusion(), extrusion_unit: 'mm' })
  const original = await saved()
  async function extrudeFace() {
    await page.mouse.click(...(await pickPoint(page, 'topFace')))
    await expect(page.locator('#message')).toContainText('Top face')
    await button('Extrude').click()
    await expect(panel.locator('.editor-title')).toContainText('Extrude')
    await expect(button('Accept')).toBeDisabled()
  }
  await extrudeFace()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  expect(await saved()).toEqual(original)

  await extrudeFace()
  await panel.getByRole('button', { name: 'New sketch' }).click()
  await expect(panel).toContainText('Extrude 1 · Top face')
  await button('Center rectangle').click()
  const center = page.locator('.face-center')
  await expect(center).toBeVisible()
  // The overlay replaces the marker on redraw. Read its position in one frame.
  const { x, y } = await page.locator('#guides').evaluate((guides) => {
    const box = guides.querySelector('.face-center')!.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  })
  await page.mouse.click(x, y)
  await page.mouse.click(x + 80, y + 46)
  await field('Width').fill('20')
  await field('Length').fill('10')
  await button('Accept').click()
  await expect(panel).toContainText('Sketch 2')
  await field('Depth').fill('5')
  await button('Accept').click()
  // Original 80 × 40 × 50.8 mm block plus the 20 × 10 × 5 mm boss.
  await expect(page.locator('#details')).toContainText('163.56 cm³')
  const rows = await saved()
  expect(rows[2]).toMatchObject({ sketch: true, reference: 2, face: 1, width: 20, length: 10 })
  expect(rows[3]).toMatchObject({ profile: 3, depth: 5, cut: false })
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('#details')).toContainText('162.56 cm³')
  await page.locator('header [data-act=redo]').click()
  await page.reload()
  await expect(page.locator('#details')).toContainText('163.56 cm³')
  expect(await saved()).toEqual(rows)
})
