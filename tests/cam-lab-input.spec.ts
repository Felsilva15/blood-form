import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

for (const process of ['router', 'wire', 'mesh']) {
  test(`${process} keeps draft edits on rejected imports and fits a narrow review`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 740 })
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    await switchWorkspace(page, 'Manufacturing')
    await page.locator('#tools').getByRole('tab', { name: 'Simulation', exact: true }).click()
    await page.locator(`[data-act=cam-${process}]`).click()
    const editor = page.getByRole('textbox', { name: 'Request JSON' })
    const draft = (await editor.inputValue()) + '\n '
    await editor.fill(draft)
    const error = page.locator('#lab-result [role=alert]')
    const file = (text: string) =>
      page.locator('#lab-file').setInputFiles({
        name: 'invalid.json',
        mimeType: 'application/json',
        buffer: Buffer.from(text),
      })
    await file('{"bad":')
    await expect(error).toContainText('invalid JSON')
    await expect(editor).toHaveValue(draft)
    await file('{"</textarea><img>":false}')
    await expect(error).toContainText('Unknown field')
    await expect(page.locator('#lab-form img')).toHaveCount(0)
    await expect(editor).toHaveValue(draft)
    await expect(page.locator('[data-lab=download]')).toBeDisabled()
    await page.locator('[data-lab=run]').click()
    await expect(page.locator('[data-lab=download]')).toBeEnabled()
    await expect(page.locator('#lab-result .lab-plot').first()).toBeVisible()
    const width = await page.locator('#lab-form').evaluate((f) => f.scrollWidth - f.clientWidth)
    expect(width).toBeLessThanOrEqual(1)
    await page.locator('[data-lab=close]').click()
    await expect(editor).toBeHidden()
  })
}
