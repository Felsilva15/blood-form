import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

for (const format of ['OBJ', '3MF', 'GLB', 'IGES'] as const) {
  test(format + ' exports from search and reopens offline through the project picker', async ({ page }) => {
    const engine = await startEngine(await readFile(resolve('src/bloodform.wasm')))
    // The dimensions in meters are exact even in a single-precision buffer.
    const stock = feature({ name: 'Calibration bar', width: 62.5, length: 31.25, depth: 15.625 })
    const src = { version: 1, name: 'Calibration', material: 'Aluminum', features: [stock], instances: [] }
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    const picker = page.locator('#open')
    await expect(picker).toHaveAttribute('accept', new RegExp('\\.' + format.toLowerCase() + '(,|$)'))
    const load = (name: string, buffer: Buffer) =>
      picker.setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
    await load('Calibration.bloodform', Buffer.from(JSON.stringify(src)))
    await expect(page.locator('#doc-name')).toHaveText('Calibration')
    await page.locator('#find').click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('input').fill('Export ' + format)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', { name: 'Export ' + format, exact: true }).click(),
    ])
    expect(download.suggestedFilename()).toBe('Calibration.' + format.toLowerCase())
    const bytes = await readFile(await download.path())
    await load('Part.' + format, bytes)
    await expect(page.locator('#doc-name')).toHaveText(format === 'IGES' ? 'Imported part' : 'Imported mesh')
    const rows = page.locator('#tree .row')
    await expect(rows).toHaveCount(2)
    await rows.last().dblclick()
    await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('24')
    await page.getByRole('button', { name: 'Accept', exact: true }).click()
    await load('Broken.' + (format === 'IGES' ? 'igs' : format), bytes.subarray(0, 13))
    await expect(page.locator('#toast')).toContainText(format)
    await page.reload()
    await expect(rows).toHaveCount(2)
    const [save] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    const doc = readProject(await readFile(await save.path(), 'utf8'))
    expect(doc.features[1].depth).toBe(24)
    expect(engine.build(doc.features)!.volume).toBeCloseTo(62.5 * 31.25 * 24, 5)
  })
}
