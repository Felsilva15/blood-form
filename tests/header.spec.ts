import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { housing } from './fixtures.ts'
import { openProject, switchWorkspace, workspacePicker } from './open-project.ts'

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

const tab = (page: Page, name: string) => page.locator('#tools').getByRole('tab', { name, exact: true })
const command = (page: Page, name: string) =>
  page.locator('#tools .ribbon-groups').getByRole('button', { name, exact: true })

async function expectStackedCommands(page: Page) {
  const header = page.locator('header')
  const project = (await header.locator('.project-bar').boundingBox())!
  const brand = (await header.locator('.brand').boundingBox())!
  expect(Math.abs(brand.x + brand.width / 2 - project.x - project.width / 2)).toBeLessThan(1)
  const picker = (await workspacePicker(page).boundingBox())!
  const tabs = (await header.getByRole('tablist').boundingBox())!
  const search = (await header.locator('#find').boundingBox())!
  const commands = (await header.locator('.ribbon-groups').boundingBox())!
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(116)
  expect(project.y + project.height).toBeLessThanOrEqual(tabs.y)
  expect(picker.x + picker.width).toBeLessThanOrEqual(tabs.x)
  expect(search.y).toBeGreaterThanOrEqual(project.y)
  expect(search.y + search.height).toBeLessThanOrEqual(project.y + project.height)
  expect(project.x + project.width - search.x - search.width).toBeLessThanOrEqual(10)
  const status = (await page.locator('footer #status').boundingBox())!
  const footer = (await page.locator('footer').boundingBox())!
  expect(footer.x + footer.width - status.x - status.width).toBeLessThanOrEqual(14)
  expect(commands.y).toBeGreaterThanOrEqual(tabs.y + tabs.height)
  for (const selector of ['[role=tab]', '.ribbon-groups button']) {
    const row = header.locator(selector)
    await expect(row.first()).toBeInViewport({ ratio: 1 })
    expect(
      await row.evaluateAll((buttons) => {
        const boxes = buttons.map((button) => button.getBoundingClientRect())
        const middle = boxes[0].top + boxes[0].height / 2
        return boxes.every(({ top, bottom }) => top < middle && bottom > middle)
      }),
    ).toBe(true)
  }
}

test('project actions, ribbon tabs and commands occupy separate rows above the canvas', async ({ page }) => {
  const header = page.locator('header')
  const tools = page.locator('#tools')
  const find = page.locator('#find')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('footer [data-act=grid]')).toHaveClass(/on/)
  await expect(page.locator('.world-origin [data-axis] text')).toHaveText(['X', 'Y', 'Z'])
  await expect(page.getByLabel('Filter history')).toBeVisible()
  await expect(page.locator('footer [data-menu=workspaces]')).toHaveCount(0)
  await expect(header.locator('.project-bar #find')).toBeVisible()
  await expect(page.locator('footer #status:last-child')).toHaveText('Ready')
  await expect(header.locator('.project-bar [data-menu=file]')).toBeVisible()
  await expect(header.locator('.project-bar [data-act=home-screen]')).toBeVisible()
  await expect(tools.getByRole('tab')).toHaveText([
    'Model',
    'Insert',
    'Modify',
    'Construct',
    'Surface',
    'Sheet Metal',
    'Weldments',
    'Mold',
    'Drawings',
    'Inspect',
    'Manage',
    'View',
  ])
  await expect(tab(page, 'Model')).toHaveAttribute('aria-selected', 'true')
  expect(
    await tools
      .locator('.command-group')
      .evaluateAll((groups) => groups.map((group) => group.getAttribute('aria-label'))),
  ).toEqual(['Sketch', 'Create', 'Modify', 'Arrange', 'Construct', 'Inspect'])
  for (const width of [1280, 1366, 1440, 1536, 1920, 2558, 1024]) {
    await page.setViewportSize({ width, height: 850 })
    await expectStackedCommands(page)
    for (const item of [
      header.locator('[data-act=redo]'),
      workspacePicker(page),
      find,
      command(page, 'Measure'),
    ]) {
      await expect(item).toBeInViewport({ ratio: 1 })
    }
    for (const row of [header, tools.getByRole('tablist'), tools.locator('.ribbon-groups')]) {
      expect(await row.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    }
    const bar = (await header.boundingBox())!
    const browser = (await page.locator('#left').boundingBox())!
    const viewport = (await page.locator('#scene').boundingBox())!
    expect(browser.x).toBe(0)
    expect(browser.y).toBe(bar.y + bar.height)
    expect(browser.height).toBe(viewport.height)
    expect(viewport.x).toBe(browser.x + browser.width)
    const cube = (await page.locator('#cube').boundingBox())!
    expect(cube.y - viewport.y).toBeLessThan(24)
    expect(cube.x + cube.width).toBeGreaterThan(viewport.x + viewport.width - 40)
  }
  await find.click()
  await expect(page.getByLabel('Search tools', { exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await command(page, 'Sketch').click()
  await expect(command(page, 'Rectangle')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tab(page, 'Model')).toHaveAttribute('aria-selected', 'true')
})

test('all workspace categories fit a single command row at desktop widths', async ({ page }) => {
  const tools = page.locator('#tools')
  for (const mode of ['Model', 'Assemble', 'Manufacturing'] as const) {
    if (mode !== 'Model') await switchWorkspace(page, mode)
    for (const name of await tools.getByRole('tab').allTextContents()) {
      await tab(page, name).click()
      const group = tools.getByRole('tabpanel', { name, exact: true })
      await expect(group.getByRole('button').first()).toBeVisible()
      for (const width of [1024, 1280, 1366, 2312]) {
        await page.setViewportSize({ width, height: 850 })
        expect(
          await group.evaluate((node) => node.scrollWidth - node.clientWidth),
          `${mode} / ${name} at ${width}px`,
        ).toBe(0)
      }
    }
  }
})

test('ribbon tabs replace the command row and preserve the active tab through edits', async ({ page }) => {
  const commands = page.locator('#tools .ribbon-groups button')
  const model = await commands.allTextContents()
  expect(model).toHaveLength(18)
  expect(model).toEqual(expect.arrayContaining(['Regions', 'Link sketch', 'Bodies']))
  const select = async (name: string) => {
    await tab(page, name).click()
    await expect(page.locator('#tools').getByRole('tab', { selected: true })).toHaveText(name)
    await expect(page.locator('#menu')).toBeHidden()
  }
  await select('Manage')
  await expect(command(page, 'STEP')).toBeDisabled()
  await select('Insert')
  await expect(command(page, 'Extrude')).toHaveCount(0)
  await command(page, 'Block').click()
  await page.getByRole('button', { name: 'Accept' }).click()
  await expect(tab(page, 'Insert')).toHaveAttribute('aria-selected', 'true')
  await expect(command(page, 'Block')).toBeVisible()
  await expect(page.locator('footer #saved')).toBeVisible()
  await expect(page.locator('#parts [data-act=insert]')).toHaveCount(0)
  await select('Manage')
  await expect(command(page, 'STEP')).toBeEnabled()
  await select('Inspect')
  await command(page, 'Mass properties').click()
  await expect(page.locator('#details')).toContainText('4.8 cm³')
  await expect(page.locator('#details .center')).toHaveAttribute('open', '')
  await select('View')
  const grid = command(page, 'Grid')
  await expect(grid).toHaveAttribute('aria-pressed', 'true')
  await grid.click()
  await expect(tab(page, 'View')).toHaveAttribute('aria-selected', 'true')
  await expect(grid).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('footer [data-act=grid]')).not.toHaveClass(/on/)
  await command(page, 'Orientation').click()
  await page.locator('#menu').getByRole('button', { name: 'Front', exact: true }).press('Enter')
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#view-name')).toHaveText('Front')
  await expect(command(page, 'Orientation')).toBeVisible()
  await command(page, 'Display').click()
  await page.locator('#menu').getByRole('button', { name: 'X-ray' }).click()
  const dimensions = command(page, 'Dimensions')
  await expect(dimensions).toHaveAttribute('aria-pressed', 'true')
  await dimensions.click()
  await expect(dimensions).toHaveAttribute('aria-pressed', 'false')
  await select('Model')
  await expect(commands).toHaveText(model)
  await expect(page.locator('#view-name')).toHaveText('Front')
})

test('arrow keys, Home and End move tab focus and selection together on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await tab(page, 'Model').focus()
  for (const [key, name] of [
    ['ArrowRight', 'Insert'],
    ['End', 'View'],
    ['ArrowLeft', 'Manage'],
    ['Home', 'Model'],
  ]) {
    await page.keyboard.press(key)
    const selected = tab(page, name)
    await expect(selected).toBeFocused()
    await expect(selected).toHaveAttribute('aria-selected', 'true')
    await expect(selected).toBeInViewport({ ratio: 0.95 })
    await expect(page.locator('#find')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#menu')).toBeHidden()
  }
  await expect(command(page, 'Extrude')).toBeVisible()
  await expect(workspacePicker(page).locator('span')).toHaveText('Model')
})

test('Assemble returns to instance commands without switching workspaces', async ({ page }) => {
  const tools = page.locator('#tools')
  await switchWorkspace(page, 'Assemble')
  await expect(tools.getByRole('tab')).toHaveText([
    'Assemble',
    'Components',
    'Motion',
    'Drawings',
    'Inspect',
    'Manage',
    'View',
  ])
  await expectStackedCommands(page)
  await expect(command(page, 'Insert')).toBeVisible()
  await tab(page, 'Inspect').click()
  await expect(command(page, 'Bill of materials')).toBeVisible()
  await expect(command(page, 'Section')).toHaveCount(0)
  await expect(command(page, 'Fastened mate')).toHaveCount(0)
  await tab(page, 'Assemble').click()
  await expect(command(page, 'Fastened mate')).toBeVisible()
  await expect(workspacePicker(page).locator('span')).toHaveText('Assemble')
  await switchWorkspace(page, 'Model')
  await expect(tab(page, 'Insert')).toBeVisible()
  await expect(command(page, 'Extrude')).toBeVisible()
})

test('the first tool opens the only workspace picker and supports keyboard navigation', async ({ page }) => {
  const picker = workspacePicker(page)
  const menu = page.locator('#menu')
  const choices = page.getByRole('button', { name: /^(Model|Assemble|Manufacturing)$/ })
  const active = menu.getByRole('button', { pressed: true })
  await expect(page.locator('#tools button').first()).toHaveAccessibleName('Switch workspace')
  await expect(choices).toHaveCount(0)
  await expect(picker.locator('strong')).toBeVisible()
  await expect(picker.locator('strong')).toHaveText('Design')
  await picker.press('Enter')
  await expect(menu.locator('.workspace-heading')).toHaveText('Design')
  await expect(choices).toHaveText(['Model', 'Assemble', 'Manufacturing'])
  await expect(active).toHaveAccessibleName('Model')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('button', { name: 'Assemble', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(picker.locator('strong')).toHaveText('Design')
  await expect(picker.locator('span')).toHaveText('Assemble')
  await expect(picker).toBeFocused()
  await expect(choices).toHaveCount(0)
  await picker.press('Enter')
  await expect(active).toHaveAccessibleName('Assemble')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('button', { name: 'Manufacturing', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(picker).toBeFocused()
  await expect(picker.locator('strong')).toHaveText('Manufacturing')
  await expect(picker.locator('span')).toHaveText('Manufacturing')
  await expect(picker).toHaveAccessibleDescription('Manufacturing')
  await expect(picker).toHaveAttribute('title', 'Manufacturing')
  await expect(page.locator('#tools').getByRole('tab')).toHaveText([
    'Milling',
    'Turning',
    'Sheet Cutting',
    'Simulation',
    'Inspect',
    'View',
  ])
  await expect(tab(page, 'Milling')).toHaveAttribute('aria-selected', 'true')
  await expect(command(page, 'Create toolpath')).toBeEnabled()
  await tab(page, 'Milling').focus()
  for (const [name, action] of [
    ['Turning', 'Turn'],
    ['Sheet Cutting', 'Sheet cut'],
    ['Simulation', 'Review toolpath'],
  ]) {
    await page.keyboard.press('ArrowRight')
    await expect(tab(page, name)).toBeFocused()
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true')
    await expect(command(page, action)).toBeVisible()
    await expect(command(page, 'Pocket')).toHaveCount(0)
  }
  await expect(command(page, 'Create toolpath')).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 740 })
  expect(await picker.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(true)
  await picker.press('Enter')
  await expect(menu.locator('.workspace-heading')).toHaveText('Manufacturing')
  await expect(active).toHaveAccessibleName('Manufacturing')
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await switchWorkspace(page, 'Model')
  await expect(picker.locator('strong')).toHaveText('Design')
  await expect(tab(page, 'Model')).toHaveAttribute('aria-selected', 'true')
  await expect(command(page, 'Create toolpath')).toHaveCount(0)
})

test('feature history scrolls independently of the filter, parts and details', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 630 })
  await openProject(page, housing())
  const tree = page.locator('#tree')
  const positions = () =>
    page
      .locator('#filter-tree, #parts, #details')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top))
  const before = await positions()
  await expect(page.locator('#parts')).toBeInViewport({ ratio: 1 })
  await tree.evaluate((node) => {
    node.scrollTop = node.scrollHeight
  })
  expect(await tree.evaluate((node) => node.scrollTop)).toBeGreaterThan(0)
  await expect(tree.locator('.row').last()).toBeInViewport()
  expect(await positions()).toEqual(before)
})

test('Browser preserves collapsed sections across search and can be hidden', async ({ page }) => {
  await page.locator('#tools [data-menu=solids]').click()
  await page.locator('#menu [data-choice=add0]').click()
  await page.getByRole('button', { name: 'Accept' }).click()
  const item = page.locator('#tree .row')
  await page.locator('#tree [data-section=features_open] > summary').click()
  await expect(item).toBeHidden()
  const filter = page.getByLabel('Filter history')
  await filter.fill('block')
  await expect(item).toHaveText('Block 1')
  await expect(item).toBeVisible()
  await filter.press('Escape')
  await expect(filter).toHaveValue('')
  await expect(page.locator('#tree [data-section=features_open]')).not.toHaveAttribute('open')
  await expect(item).toBeHidden()
  await page.locator('#tree [data-section=document_open] > summary').click()
  await expect(page.locator('#parts')).toBeHidden()
  await page.getByTitle('Hide model').click()
  await expect(page.locator('#left')).toBeHidden()
  await page.getByTitle('Show model').click()
  await page.locator('#tree [data-section=document_open] > summary').click()
  await expect(page.locator('#parts')).toBeVisible()
})

test('New part sits immediately before the project name in the footer', async ({ page }) => {
  await openProject(page, housing())
  const create = page.getByRole('button', { name: 'New part studio', exact: true })
  await expect(page.locator('header [data-act=add-studio]')).toHaveCount(0)
  await expect(page.locator('footer [data-act=add-studio] + #project-tabs #doc-name')).toBeVisible()
  await expect(page.locator('#tree .row')).toHaveCount(8)
  await create.click()
  await expect(page.locator('#doc-name')).toHaveText('Part Studio 1')
  await expect(page.locator('#project-tabs [role=tab]')).toHaveText([housing().name, 'Part Studio 1'])
  await expect(page.locator('#tree .row')).toHaveCount(0)
})

test('compact layouts keep search, scrollable commands and footer controls reachable', async ({ page }) => {
  const footer = page.locator('footer')
  const find = page.locator('#find')
  const rename = footer.locator('[data-act=rename]')
  const agent = footer.locator('[data-act=agent]')
  const preferences = footer.locator('[data-menu=preferences]')
  for (const width of [1023, 768, 375, 390, 320]) {
    await page.setViewportSize({ width, height: 770 })
    await expectStackedCommands(page)
    for (const item of [
      footer.locator('[data-act=add-studio]'),
      footer.locator('#status'),
      rename,
      agent,
      preferences,
      page.locator('header [data-act=redo]'),
      workspacePicker(page),
      find,
    ]) {
      await expect(item).toBeInViewport({ ratio: 1 })
    }
    for (const row of [page.locator('header'), footer])
      expect(await row.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  }
  await expect(agent).toHaveAccessibleName('Agent')
  await expect(find).toHaveAccessibleName('Search commands')
  await tab(page, 'View').click()
  await command(page, 'Orientation').click()
  const front = page.locator('#menu').getByRole('button', { name: 'Front', exact: true })
  await expect(front).toBeInViewport({ ratio: 1 })
  await front.click()
  await expect(page.locator('#view-name')).toHaveText('Front')
  await tab(page, 'Insert').click()
  await expect(command(page, 'Block')).toBeInViewport()
  await tab(page, 'Model').click()
  const measure = command(page, 'Measure')
  await page.locator('.ribbon-groups').hover()
  await page.mouse.wheel(0, 1000)
  await expect(measure).toBeInViewport({ ratio: 1 })
  await measure.click()
  await expect(measure).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await switchWorkspace(page, 'Assemble')
  await switchWorkspace(page, 'Manufacturing')
  await expect(command(page, 'Create toolpath')).toBeInViewport()
  await switchWorkspace(page, 'Model')
  await rename.click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('a narrow workspace keeps live dimensions and camera controls clear of the editor', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 })
  await page.locator('#tools [data-menu=solids]').click()
  await page.locator('#menu [data-choice=add0]').click()
  const panel = page.locator('#properties')
  await expect(panel).toBeVisible()
  for (const width of [900, 820, 801, 800, 740, 701, 700, 600, 910, 911, 1024]) {
    await page.setViewportSize({ width, height: 700 })
    // ResizeObserver updates the canvas first, then the next frame redraws its SVG guides.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    const bounds = (await panel.boundingBox())!
    const labels = await page
      .locator('.dim [data-field]')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().left))
    expect(labels, `dimensions at ${width}px`).toHaveLength(3)
    expect(Math.min(...labels), `editor clearance at ${width}px`).toBeGreaterThan(bounds.x + bounds.width)
    const camera = (await page.locator('#camera').boundingBox())!
    expect(camera.x > bounds.x + bounds.width || camera.y > bounds.y + bounds.height).toBe(true)
    await expect(page.locator('#camera')).toBeInViewport({ ratio: 1 })
  }
})
