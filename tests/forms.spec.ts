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

// Draw using the actual sketch tools. Opening a fixture and picking its feature
// would hide a lost selection between accepting the sketch and starting a form.
for (const [tool, shape, operation, form] of [
  ['Circle', 1, 'Revolve', 1],
  ['Slot', 2, 'Sweep', 2],
  ['Polygon', 3, 'Loft', 3],
  ['Ellipse', 5, 'Path sweep', 4],
  ['Polyline', 4, 'Multi-section loft', 5],
  ['Center rectangle', 0, 'Screw sweep', 6],
] as const) {
  test(tool + ' feeds ' + operation + ' directly from the ribbon', async ({ page }) => {
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Sketch').click()
    await button(tool).click()
    const { x, y } = await page.evaluate(() => {
      const bounds = document.querySelector('.world-origin .zero')!.getBoundingClientRect()
      return { x: bounds.x + bounds.width / 2 + 70, y: bounds.y + bounds.height / 2 }
    })
    await page.mouse.click(x, y)
    if (tool === 'Polyline') await page.mouse.click(x + 50, y)
    await page.mouse.click(x + 50, y + 24)
    if (tool === 'Polyline') {
      await page.mouse.click(x + 10, y + 30)
      await page.keyboard.press('Enter')
    }
    await button('Accept').click()
    if (operation !== 'Revolve') await page.getByRole('tab', { name: 'Insert', exact: true }).click()
    await button(operation).click()
    await expect(page.locator('#status')).toContainText(operation + ' · Preview')
    await button('Accept').click()
    await expect(page.locator('#parts .count')).toHaveText('1')
    const features = await page.evaluate(
      () => JSON.parse(localStorage.getItem('bloodform:document:1')!).features,
    )
    expect(features).toMatchObject([
      { sketch: true, shape },
      { form, profile: 1 },
    ])
    await page.locator('header [data-act=undo]').click()
    await expect(page.locator('#parts .count')).toHaveText('0')
    await expect(page.locator('[data-region="0"]')).toHaveClass(/picked/)
    await page.locator('header [data-act=redo]').click()
    await expect(page.locator('#parts .count')).toHaveText('1')
  })
}
