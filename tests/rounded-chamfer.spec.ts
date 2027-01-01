import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test('chamfer the four top sides and four rounded corners of a pocketed block', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const fillet = (name: string, reference: number, radius: number) =>
    feature({
      name,
      dress: 1,
      reference,
      radius,
      edge: 201,
      extra_edges: [202, 203, 204].map((edge) => ({ reference, edge })),
    })
  await openProject(page, {
    ...empty(),
    name: 'Rounded pocket',
    features: [
      feature({ name: 'Block 1', width: 60, length: 60, depth: 26 }),
      feature({ name: 'Pocket 1', cut: true, reference: 1, width: 36, length: 36, depth: 16 }),
      fillet('Fillet 1', 2, 5),
      fillet('Fillet 2', 1, 3),
    ],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  await button('Chamfer').click()
  const box = (await page.locator('#work').boundingBox())!
  // The square fits by height. Pick each arc halfway between its tangencies.
  const cx = box.x + box.width / 2 + 100
  const cy = box.y + box.height / 2 - 7
  const scale = (0.63 * box.height) / 60
  const r = 27 + 3 * Math.SQRT1_2
  const picks = [
    [0, -30],
    [30, 0],
    [-r, -r],
    [r, -r],
    [0, 30],
    [-30, 0],
    [r, r],
    [-r, r],
  ]
  const refs = page.locator('.finish-edges li')
  for (const [index, [x, y]] of picks.entries()) {
    await page.mouse.click(cx + x * scale, cy - y * scale)
    await expect(refs).toHaveCount(index + 1)
    await expect(button('Accept')).toBeEnabled()
  }
  await expect(refs.filter({ hasText: 'Fillet 2' })).toHaveCount(4)
  await expect(page.locator('.reference-edge')).toHaveCount(8)
  await expect(button('Accept')).toBeEnabled()
  // The 1 mm bevel removes 116.37 mm³ from the 73,006.71 mm³ faceted part.
  await expect(page.locator('#details')).toContainText('72.89 cm³')
  await button('Accept').click()
  await switchWorkspace(page, 'Manufacturing')
  await button('Part relief').click()
  await button('Generate toolpath').click()
  await expect(page.locator('#cam-error')).toBeEmpty()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  await page.keyboard.press('Escape')
  await switchWorkspace(page, 'Model')
  await page.reload()
  await button('Chamfer 1').dblclick()
  await expect(refs).toHaveCount(8)
  await expect(button('Accept')).toBeEnabled()
  await expect(page.locator('#details')).toContainText('72.89 cm³')
})
