import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

for (const [name, field, value, volume] of [
  ['Revolve', 'Turn angle', '90', '0.75 cm³'],
  ['Sweep', 'End offset Y', '8', '0.96 cm³'],
  ['Loft', 'End scale', '2', '2.24 cm³'],
]) {
  test(
    name + ' uses the selected sketch, previews the solid and keeps editable dimensions offline',
    async ({ page }) => {
      await page.context().setOffline(true)
      await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
      await expect(page.locator('#loading')).toBeHidden()
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const input = page.getByRole('spinbutton', { name: field, exact: true })
      const sketch = feature({ name: 'Section sketch', sketch: true, x: 10, width: 8, length: 6 })
      await openProject(page, { ...empty(), name: 'Section test', features: [sketch] })
      await button('Section sketch').click()
      await button('Solid').click()
      await page.locator('#menu').getByText(name, { exact: true }).click()
      await expect(input).toBeVisible()
      if (name === 'Revolve') {
        await input.fill('0')
        await expect(button('Accept')).toBeDisabled()
        await expect(page.locator('#error')).toContainText('Revolve')
      }
      await input.fill(value)
      await expect(page.locator('#details')).toContainText(volume)
      await button('Accept').click()
      await page.reload()
      await button(name + ' 1').dblclick()
      await expect(input).toHaveValue(value + '.00')
      await expect(page.locator('#details')).toContainText(volume)
      await page.keyboard.press('Escape')
    },
  )
}
