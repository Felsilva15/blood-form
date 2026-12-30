import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readProject } from '../src/project.ts'

const offline = (name: string) => pathToFileURL(resolve('dist/' + name + '.html')).href

// Use actual gallery downloads so field names, optional arrays and edge IDs
// pass through the same serializer and importer as in a saved document.
test('gallery projects preserve corrected geometry and rim picks after invalid previews and a file round trip', async ({
  context,
  page,
}) => {
  // This test opens, edits, saves and reopens twelve designs using software WebGL in CI.
  test.setTimeout(process.env.CI ? 360_000 : 60_000)
  await context.setOffline(true)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const gallery = await context.newPage()
  gallery.on('pageerror', (error) => errors.push(error.message))
  await gallery.goto(offline('KernelGallery'))
  await expect(gallery.locator('.tile')).toHaveCount(217, { timeout: 20000 })
  await page.goto(offline('BloodForm'))
  await expect(page.locator('#loading')).toBeHidden()
  for (const [title, field, bad, value] of [
    ['Three-axis miter', 'Station 1 Z', '0', '15'],
    ['Twisted transition', 'Station 2 scale', '0', '0.75'],
    ['Raised thread', 'Pitch', '0', '7'],
    ['Four direct tube rims', 'Radius', '4', '1.5'],
    ['Annular channel', 'Thickness', '8', '3'],
    ['Tapered fillet', 'End radius', '100', '3'],
    ['Two-distance chamfer', 'Second distance', '100', '4'],
    ['Hollow sphere', 'Thickness', '20', '4'],
    ['Intersecting drums', 'Diameter', '0', '18'],
    ['Cylindrical lens', 'Diameter', '0', '18'],
    ['Crescent cut', 'Diameter', '0', '18'],
    ['Tilted unequal lens', 'Rotation', '20000', '45'],
  ]) {
    await test.step(title, async () => {
      await gallery
        .locator('.tile')
        .filter({ has: gallery.getByText(title, { exact: true }) })
        .click()
      const analytic = await gallery.getByRole('dialog').getByText('Analytic', { exact: true }).isVisible()
      const pending = gallery.waitForEvent('download')
      await gallery.getByRole('button', { name: 'Save project', exact: true }).click()
      const file = await pending
      await gallery.keyboard.press('Escape')
      const original = await readFile(await file.path())
      const doc = readProject(original.toString())
      expect(doc.name).toBe(title)
      await page.locator('#open').setInputFiles({
        name: file.suggestedFilename(),
        mimeType: 'application/octet-stream',
        buffer: original,
      })
      await expect(page.locator('#doc-name')).toHaveText(title)
      const row = page.locator('#tree .row').last()
      await row.dblclick()
      const input = page.getByRole('spinbutton', { name: field, exact: true })
      const accept = page.getByRole('button', { name: 'Accept', exact: true })
      if (title === 'Four direct tube rims') {
        for (const rim of ['Top bore rim', 'Bottom bore rim', 'Top outer rim', 'Bottom outer rim'])
          await expect(page.locator('#properties')).toContainText(rim)
      }
      await input.fill(bad)
      await expect(accept).toBeDisabled()
      const issue = page.locator('#error')
      await expect(issue).toBeVisible()
      const message = await issue.innerText()
      await row.hover()
      await page.mouse.move(640, 430)
      await expect(issue).toHaveText(message)
      expect(message.trim()).not.toEqual('')
      await expect(accept).toBeDisabled()
      expect(Number(await input.inputValue())).toBe(Number(bad))
      await input.fill(value)
      await expect(accept).toBeEnabled()
      await accept.click()
      const before = await page.locator('#details').textContent()
      if (analytic) expect(before).toContain('Analytic')
      const [saved] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
      const buffer = await readFile(await saved.path())
      const changed = readProject(buffer.toString())
      expect(changed.features.slice(0, -1)).toEqual(doc.features.slice(0, -1))
      expect(changed.features.at(-1)).not.toEqual(doc.features.at(-1))
      await page.getByRole('button', { name: 'File', exact: true }).click()
      await page.getByText('New part', { exact: true }).click()
      await expect(page.locator('#doc-name')).toHaveText('Untitled part')
      await page
        .locator('#open')
        .setInputFiles({ name: saved.suggestedFilename(), mimeType: 'application/octet-stream', buffer })
      await expect(page.locator('#doc-name')).toHaveText(title)
      expect(await page.locator('#details').textContent()).toBe(before)
      await row.dblclick()
      expect(Number(await input.inputValue())).toBe(Number(value))
      await page.keyboard.press('Escape')
    })
  }
  expect(errors).toEqual([])
})
