import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { empty, feature } from '../src/project.ts'

for (const name of ['Bounding box', 'Bounding cylinder X', 'Bounding cylinder Y', 'Bounding cylinder Z']) {
  test(name + ' previews from search and reopens its editable stock allowance', async ({ page }) => {
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    await openProject(page, {
      ...empty(),
      name: 'Blank',
      features: [feature({ name: 'Source', width: 6, length: 8, depth: 10 })],
    })
    await click('Search commands')
    await page.getByPlaceholder('Search tools…').fill(name)
    await click(name)
    const clearance = page.getByRole('spinbutton', { name: 'Clearance', exact: true })
    await clearance.fill('-1')
    await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeDisabled()
    await clearance.fill('1.5')
    await click('Accept')
    await expect(page.locator('#tree .row').last()).toContainText(name)
    await page.reload()
    await page.locator('#tree .row').last().dblclick()
    expect(Number(await clearance.inputValue())).toBe(1.5)
    await page.keyboard.press('Escape')
    await expect(page.locator('#tree .row')).toHaveCount(2)
  })
}
