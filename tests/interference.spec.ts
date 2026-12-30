import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

test('assembly interference is a read-only search command that recomputes after Undo', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const report = async () => {
    await click('Search commands')
    await page.getByPlaceholder('Search tools…').fill('interference')
    await click('Check interference')
    await expect(page.getByRole('heading', { name: 'Assembly interference' })).toBeVisible()
  }
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await page.getByRole('tab', { name: 'Insert' }).click()
  await click('Block')
  await click('Accept')
  await switchWorkspace(page, 'Assemble')
  for (const x of [0, 1]) {
    await click('Insert')
    await click('Part 1')
    await page.getByRole('spinbutton', { name: 'X offset' }).fill(String(x))
    await click('Accept')
  }
  await report()
  await expect(page.locator('dialog')).toContainText('Instances 1 and 2')
  await expect(page.locator('dialog')).toContainText('mm³')
  await click('Done')
  await page.locator('header [data-act=undo]').click()
  await expect(page.locator('#tree .row')).toHaveCount(1)
  await report()
  await expect(page.locator('dialog')).toContainText('At least two')
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).not.toBeVisible()
})
