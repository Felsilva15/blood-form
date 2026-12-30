import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readProject } from '../src/project.ts'
import { extrusion, fastenedPair } from './fixtures.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

async function home(page: Page) {
  const screen = page.locator('#home-screen')
  if (!(await screen.isVisible())) await page.locator('header [data-act=home-screen]').click()
  await expect(screen).toBeVisible()
  await expect(page.locator('#scene')).toBeHidden()
  await expect(page.locator('#command')).toBeHidden()
  return screen
}

test('Escape and Back return from Home to the same model and camera', async ({ page }) => {
  const doc = extrusion()
  await openProject(page, doc)
  await page.locator('#cube [data-view=Top]').click()
  const screen = await home(page)
  await expect(screen.locator('#home-title')).toHaveText('Projects')
  await expect(screen.locator('button:not([data-bui]), kbd:not([data-bui])')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(screen).toBeHidden()
  await expect(page.locator('#scene')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 770 })
  await home(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await screen.getByRole('button', { name: 'Back to ' + doc.name }).click()
  await expect(screen).toBeHidden()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await expect(page.locator('#view-name')).toHaveText('Top')
  await expect(page.locator('#tree .row')).toHaveCount(doc.features.length)
})

test('Home keeps project actions and previews reachable across window sizes', async ({ page }) => {
  const doc = extrusion()
  doc.name = 'Long mounting plate with a very long project name'
  await openProject(page, doc)
  const toggle = page.locator('header [data-act=home-screen]')
  await toggle.press('Enter')
  const screen = page.locator('#home-screen')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(screen.locator('[aria-current=page]')).toHaveAccessibleName('Projects')
  await page.setViewportSize({ width: 320, height: 610 })
  const menu = screen.locator('.home-menu summary')
  await expect(menu).toHaveText('Actions')
  await expect(screen.getByRole('button', { name: 'Back to ' + doc.name })).toBeInViewport()
  await menu.press('Enter')
  await screen.getByRole('button', { name: 'Preferences' }).press('Enter')
  await expect(screen.locator('#home-title')).toHaveText('Preferences')
  await expect(screen.locator('.home-menu')).not.toHaveAttribute('open')
  await menu.press('Enter')
  await screen.getByRole('button', { name: 'Projects' }).press('Enter')
  const last = screen.locator('.home-sample').last()
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 610 })
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
    expect(await screen.locator('.home-content').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    )
    await expect
      .poll(() =>
        last
          .locator('canvas')
          .evaluate(
            (c: HTMLCanvasElement) =>
              c.clientWidth > 0 && c.width === c.clientWidth * 2 && c.height === c.clientHeight * 2,
          ),
      )
      .toBe(true)
  }
  await expect(menu).toBeHidden()
  await expect(screen.locator('.home-nav [data-act=home-new]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
})

test('all six Home previews open editable histories, including the five-link chain', async ({ page }) => {
  const titles = [
    'Centrifugal impeller',
    'Machinist’s vise',
    'Clevis chain',
    'Air-cooled cylinder',
    'Brass drive gear',
    'Twisted transition duct',
  ]
  const screen = await home(page)
  const samples = screen.locator('.home-sample')
  await expect(samples.locator('span:not(.home-preview)')).toHaveText(titles)
  for (const [i, title] of titles.entries()) {
    const card = samples.nth(i)
    await expect(card).toHaveAccessibleName(title)
    const canvas = card.locator('canvas[data-sample="' + i + '"]')
    await canvas.scrollIntoViewIfNeeded()
    await expect
      .poll(
        () =>
          canvas.evaluate((node: HTMLCanvasElement) => {
            const pixels = node.getContext('2d')!.getImageData(0, 0, node.width, node.height).data
            let opaque = 0
            for (let alpha = 3; alpha < pixels.length; alpha += 4) {
              if (pixels[alpha] > 127) opaque++
            }
            return opaque / (node.width * node.height)
          }),
        { message: title + ' should have a rendered preview', timeout: 15000 },
      )
      .toBeGreaterThan(0.01)
    await card.click()
    await expect(screen).toBeHidden()
    await expect(page.locator('#doc-name')).toHaveText(title)
    if (title === 'Clevis chain') {
      await expect(page.locator('#tools [data-act=fasten]')).toBeVisible()
      await expect(page.locator('#tree .row')).toHaveCount(5)
      await expect(page.locator('#tree .row .fixed')).toHaveCount(1)
      await expect(page.locator('#tree .mates button')).toHaveText([
        'Fastened · 2 to 1',
        'Fastened · 3 to 2',
        'Fastened · 4 to 3',
        'Fastened · 5 to 4',
      ])
      await switchWorkspace(page, 'Model')
    }
    const project = readProject(await page.evaluate(() => localStorage.getItem('bloodform:document:1')!))
    expect(project.name).toBe(title)
    expect(project.features.length).toBeGreaterThan(1)
    const features = page.locator('#tree [data-act=feature]')
    await expect(features).toHaveText(project.features.map((feature) => feature.name))
    await expect(page.locator('#parts .count')).toHaveText('1')
    await expect(page.locator('#tree .failed, #tree .warn')).toHaveCount(0)
    await features.first().dblclick()
    await expect(page.locator('#properties')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Accept' })).toBeEnabled()
    await page.keyboard.press('Escape')
    if (i + 1 < titles.length) await home(page)
  }
})

test('editing the duct inlet rebuilds its volume and survives reload', async ({ page }) => {
  const screen = await home(page)
  await screen.getByRole('button', { name: 'Twisted transition duct', exact: true }).click()
  const inlet = page.locator('#tree').getByRole('button', { name: 'Inlet flange', exact: true })
  const width = page.getByRole('spinbutton', { name: 'Width', exact: true })
  const volume = page.locator('#details .stat').filter({ hasText: 'Volume' }).locator('b')
  const before = await volume.innerText()
  await inlet.dblclick()
  await width.fill('110')
  await page.getByRole('button', { name: 'Accept' }).click()
  await expect(page.locator('#properties')).toBeHidden()
  await expect(volume).not.toHaveText(before)
  const after = await volume.innerText()

  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Twisted transition duct')
  await expect(volume).toHaveText(after)
  await expect(page.locator('#tree .failed, #tree .warn')).toHaveCount(0)
  await inlet.dblclick()
  await expect(width).toHaveValue('110.00')
})

test('Home opens a project, recovers it after New and reopens it from Recent', async ({ page }) => {
  const doc = fastenedPair()
  const screen = await home(page)
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    screen.locator('.home-nav [data-act=open]').click(),
  ])
  await chooser.setFiles({
    name: doc.name + '.bloodform',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(JSON.stringify(doc)),
  })
  await expect(screen).toBeHidden()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await home(page)
  await expect(screen.locator('.home-recent')).toContainText(doc.name)
  await screen.locator('[data-act=home-new]').click()
  await screen.locator('[data-act=home-part]').click()
  await expect(screen).toBeHidden()
  await expect(page.locator('#tree .row')).toHaveCount(0)
  await home(page)
  await screen.locator('[data-act=home-recover]').click()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await expect(page.locator('#tree .row')).toHaveCount(doc.features.length)
  await openProject(page, extrusion())
  await home(page)
  await screen.locator('.home-recent').getByRole('button', { name: doc.name, exact: true }).click()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await expect(page.locator('#tree .row')).toHaveCount(doc.features.length)
  await switchWorkspace(page, 'Assemble')
  await expect(page.locator('#tree .row')).toHaveCount(doc.instances.length)
})

test('New assembly creates an empty document without losing the previous part', async ({ page }) => {
  const doc = extrusion()
  await openProject(page, doc)
  const screen = await home(page)
  await screen.locator('[data-act=home-new-assembly]').click()
  await expect(screen).toBeHidden()
  await expect(page.locator('#doc-name')).not.toHaveText(doc.name)
  await expect(page.locator('#tools [data-act=fasten]')).toBeVisible()
  await expect(page.locator('#tree .row')).toHaveCount(0)
  await switchWorkspace(page, 'Model')
  await expect(page.locator('#parts .count')).toHaveText('0')
  await home(page)
  await screen.locator('[data-act=home-recover]').click()
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await expect(page.locator('#parts .count')).toHaveText('1')
})

test('Home Save and Save As download editable files and preserve the active project name', async ({
  page,
}) => {
  const doc = extrusion()
  await openProject(page, doc)
  const screen = await home(page)
  const saving = page.waitForEvent('download')
  await screen.locator('.home-nav [data-act=save]').click()
  const saved = await saving
  expect(saved.suggestedFilename()).toBe(doc.name + '.bloodform')
  const original = readProject(await readFile(await saved.path(), 'utf8'))
  expect(original).toEqual(doc)
  await home(page)
  await screen.locator('[data-act=home-save-as]').click()
  const name = page.locator('#dialog input')
  await name.fill('Fixture copy')
  const copying = page.waitForEvent('download')
  await name.press('Enter')
  const copy = await copying
  expect(copy.suggestedFilename()).toBe('Fixture copy.bloodform')
  expect(readProject(await readFile(await copy.path(), 'utf8')).features).toEqual(original.features)
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
  await home(page)
  await expect(screen.locator('.home-recent')).toContainText('Fixture copy')
})

test('Home matches the workbench panels, selected tab and canvas in both themes', async ({ page }) => {
  const colors = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const { backgroundColor, color } = getComputedStyle(element)
      return { backgroundColor, color }
    })
  for (const theme of ['Light', 'Dark']) {
    await page.locator('footer [data-menu=preferences]').click()
    await page.locator('#menu').getByRole('button', { name: theme, exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase())
    const panels = ['.project-bar', '#command', '#left', 'footer']
    const palette = await Promise.all(panels.map(colors))
    const tab = await colors('.ribbon-menus [aria-selected=true]')
    const canvas = await colors('#work')

    const screen = await home(page)
    const nav = await colors('.home-nav')
    for (const [index, panel] of panels.entries()) {
      expect(nav, `${theme} navigation should match ${panel}`).toEqual(palette[index])
    }
    await expect(screen.locator('[aria-current=page]')).toHaveAccessibleName('Projects')
    expect(await colors('.home-nav [aria-current=page]')).toEqual(tab)
    expect(await colors('#home-screen')).toEqual(canvas)
    await page.keyboard.press('Escape')
    await expect(screen).toBeHidden()
  }
})

test('Home preferences update the viewport and persist the theme', async ({ page }) => {
  const screen = await home(page)
  await screen.locator('[data-act=home-preferences]').click()
  await screen.getByRole('button', { name: 'Light' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  const grid = screen.getByRole('button', { name: 'Grid' })
  await expect(grid).toHaveAttribute('aria-pressed', 'true')
  await grid.click()
  await expect(grid).toHaveAttribute('aria-pressed', 'false')
  await screen.locator('[data-act=home-back]').click()
  await expect(page.locator('footer [data-act=grid]')).not.toHaveClass(/on/)
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('Home templates set extrusion units and keep them after a reload', async ({ page }) => {
  for (const [card, unit] of [
    ['home-mm', 'mm'],
    ['home-inch', 'in'],
  ]) {
    const screen = await home(page)
    await screen.locator('[data-act=' + card + ']').click()
    await page.reload()
    await expect(page.locator('#loading')).toBeHidden()
    await page.locator('.planes [data-act=plane]').click()
    await page.locator('#tools [data-act=sketch]').click()
    await page.locator('#tools [data-act=normal]').click()
    await page.locator('#tools [data-act=sketch0]').click()
    await page.mouse.click(650, 310)
    await page.mouse.click(942, 515)
    await page.getByRole('button', { name: 'Accept' }).click()
    await page.locator('[data-region]').click()
    await page.locator('#tools [data-act=extrude]').click()
    await expect(page.getByLabel('Units', { exact: true })).toHaveValue(unit)
    await page.keyboard.press('Escape')
  }
})

test('Home preserves the active export geometry and reports the current design', async ({ page }) => {
  const doc = extrusion()
  await openProject(page, doc)
  await page.locator('#tree [data-act=feature]').first().click()
  const screen = await home(page)
  await screen.locator('[data-act=home-properties]').click()
  await expect(screen.locator('dl')).toContainText(doc.name)
  await screen.locator('[data-act=home-export]').click()
  for (const format of ['step', 'stl', 'dxf']) {
    const download = page.waitForEvent('download')
    await screen.locator('[data-act=' + format + ']').click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(new RegExp('\\.' + format + '$'))
    const data = await readFile(await file.path())
    expect(data.byteLength).toBeGreaterThan(100)
    if (format === 'step') expect(data.toString()).toContain('ISO-10303-21')
  }
  await page.keyboard.press('Escape')
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
})
