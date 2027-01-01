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
  // This test opens, edits, saves and reopens gallery designs using software WebGL in CI.
  test.setTimeout(process.env.CI ? 360_000 : 60_000)
  await context.setOffline(true)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const gallery = await context.newPage()
  gallery.on('pageerror', (error) => errors.push(error.message))
  await gallery.goto(offline('KernelGallery'))
  await expect(gallery.locator('.tile')).toHaveCount(469, { timeout: 20000 })
  await page.goto(offline('BloodForm'))
  await expect(page.locator('#loading')).toBeHidden()
  for (const [title, field, bad, value, featureName] of [
    ['Three-axis miter', 'Station 1 Z', '0', '15'],
    ['Twisted transition', 'Station 2 scale', '0', '0.75'],
    ['Raised thread', 'Pitch', '0', '7'],
    ['Four direct tube rims', 'Radius', '4', '1.5'],
    ['Annular channel', 'Thickness', '8', '3'],
    ['Tapered fillet', 'End radius', '100', '3'],
    ['Fillet continuity study', 'Radius', '0', '12', 'G3 curvature rate'],
    ['Two-distance chamfer', 'Second distance', '100', '4'],
    ['Hollow sphere', 'Thickness', '20', '4'],
    ['Intersecting drums', 'Diameter', '0', '18'],
    ['Cylindrical lens', 'Diameter', '0', '18'],
    ['Crescent cut', 'Diameter', '0', '18'],
    ['Tilted unequal lens', 'Rotation', '20000', '45'],
    ['Raised seal tray', 'Distance', '25', '3', 'Offset rim'],
    ['Overhanging wear rail', 'Distance', '20', '3', 'Offset both faces'],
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
      const index = featureName
        ? doc.features.findIndex((f) => f.name === featureName)
        : doc.features.length - 1
      expect(index).toBeGreaterThanOrEqual(0)
      const row = featureName
        ? page.getByRole('button', { name: featureName, exact: true })
        : page.locator('#tree .row').last()
      await row.dblclick()
      const input = page.getByRole('spinbutton', { name: field, exact: true })
      const accept = page.getByRole('button', { name: 'Accept', exact: true })
      if (title === 'Fillet continuity study') {
        await expect(page.getByRole('combobox', { name: 'Continuity' })).toHaveValue('3')
      }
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
      expect(changed.features.filter((_, i) => i !== index)).toEqual(
        doc.features.filter((_, i) => i !== index),
      )
      expect(changed.features[index]).not.toEqual(doc.features[index])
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
      if (title === 'Fillet continuity study') {
        await expect(page.getByRole('combobox', { name: 'Continuity' })).toHaveValue('3')
      }
      await page.keyboard.press('Escape')
    })
  }
  expect(errors).toEqual([])
})

test('download an offset transition, update its single input and reopen the regenerated shell', async ({
  page,
  context,
}) => {
  await context.setOffline(true)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto(offline('KernelGallery'))
  const tile = page.locator('.tile').filter({ hasText: 'Offset transition collar' })
  await expect(tile).toBeVisible({ timeout: 20000 })
  await tile.click()
  const [download] = await Promise.all([page.waitForEvent('download'), button('Save project').click()])
  const design = await readFile(await download.path())
  await page.goto(offline('BloodForm'))
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Collar.bloodform', mimeType: 'application/octet-stream', buffer: design })
  await expect(page.locator('#details')).toContainText('5.84 cm³')
  await button('Inlet').click()
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('Parameters')
  await button('Parameters').click()
  await page.getByLabel('Expressions').fill('let rise = 30')
  await button('Apply').click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  const live = await page.locator('#details').textContent()
  expect(live).not.toContain('5.84 cm³')
  const [saved] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const doc = readProject(await readFile(await saved.path(), 'utf8'))
  expect(doc.features[1]).toMatchObject({ depth: 30, offset_x: 10, end_scale: 0.5 })
  expect(doc.features[2].thickness).toBe(2.5)
  await page.reload()
  await expect(page.locator('#details')).toHaveText(live!)
  await button('Taper').dblclick()
  await expect(page.getByRole('spinbutton', { name: 'End scale', exact: true })).toHaveAttribute(
    'readonly',
    '',
  )
  await page.keyboard.press('Escape')
  await button('Open ends').dblclick()
  await expect(page.getByRole('spinbutton', { name: 'Thickness', exact: true })).toHaveAttribute(
    'readonly',
    '',
  )
})

test('gallery drawing sheets use distinct layouts and save a section copy without changing the original', async ({
  page,
  context,
}) => {
  await context.setOffline(true)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto(offline('KernelGallery'))
  await page.locator('.tile').filter({ hasText: 'Slide rail drawing set' }).click({ timeout: 20000 })
  const [download] = await Promise.all([page.waitForEvent('download'), button('Save project').click()])
  const design = await readFile(await download.path())
  await page.goto(offline('BloodForm'))
  await expect(page.locator('#loading')).toBeHidden()
  await page
    .locator('#open')
    .setInputFiles({ name: 'Rail.bloodform', mimeType: 'application/octet-stream', buffer: design })
  const manage = async () => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill('Drawing sheets')
    await button('Drawing sheets').click()
  }
  const dxf = async (name: string) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button('Export ' + name).click()])
    return readFile(await file.path(), 'utf8')
  }
  await manage()
  const shop = await dxf('Shop')
  expect(shop).toContain('\n1\nA3\n')
  expect(shop).toContain('\nDIMENSION\n')
  await manage()
  const outline = await dxf('Outline')
  expect(outline).toContain('\n1\nLetter\n')
  expect(outline).not.toContain('\nDIMENSION\n')
  await manage()
  await button('Edit Shop').click()
  await page.getByLabel('Sheet name').fill('Web')
  await page.getByLabel('Section view', { exact: true }).selectOption('2')
  await page.getByLabel('Section position', { exact: true }).fill('30')
  await page.getByLabel('Scale', { exact: true }).fill('0.5')
  await button('Save sheet').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.reload()
  await manage()
  await button('Edit Web').click()
  await expect(page.getByLabel('Section view', { exact: true })).toHaveValue('2')
  await expect(page.getByLabel('Section position', { exact: true })).toHaveValue('30.0')
  const section = await dxf('Web')
  expect(section).toContain('Z = 6 mm')
  expect(section).toContain('SECTION_HATCH')
  expect(section.match(/\nLWPOLYLINE\n/g)).toHaveLength(5)
  await manage()
  expect(await dxf('Shop')).toBe(shop)
})
