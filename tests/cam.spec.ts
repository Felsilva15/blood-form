import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CamPlan } from '../src/engine.ts'
import { empty, feature } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
})

async function downloadJSON(page: Page, id: string) {
  const download = page.waitForEvent('download')
  await page.locator(id).click()
  return JSON.parse(await readFile(await (await download).path(), 'utf8'))
}

const tab = (page: Page, name: string) => page.locator('#tools').getByRole('tab', { name, exact: true })
const operations = (page: Page) =>
  page
    .locator('#cam-operation option')
    .evaluateAll((items) => items.map((item) => item.getAttribute('value')))

test('part relief plans the finished pocket, plays the kernel moves and invalidates stale results', async ({
  page,
}) => {
  const fillet = (reference: number, radius: number) =>
    feature({
      reference,
      radius,
      dress: 1,
      edge: 201,
      extra_edges: [202, 203, 204].map((edge) => ({ edge, reference })),
    })
  await openProject(page, {
    ...empty(),
    name: 'Chamfered part',
    features: [
      feature({ width: 60, length: 60, depth: 26 }),
      feature({ width: 36, length: 36, depth: 16, cut: true, reference: 1 }),
      fillet(2, 5),
      fillet(1, 3),
      feature({
        dress: 2,
        reference: 1,
        edge: 3,
        bevel: 1,
        extra_edges: [4, 665, 765, 1, 2, 465, 565].map((edge) => ({ edge, reference: edge > 400 ? 4 : 1 })),
      }),
    ],
  })
  const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  const before = await saved()
  await switchWorkspace(page, 'Manufacturing')
  await page.getByRole('button', { name: 'Create toolpath', exact: true }).click()
  await expect(page.locator('#cam-operation')).toHaveValue('relief')
  expect(await operations(page)).toEqual(['relief', 'face', 'pocket', 'drill'])
  await page.locator('#cam-generate').click()
  await expect(page.locator('#cam-error')).toBeEmpty()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  await expect(page.locator('#cam-results')).toContainText('Remaining')
  const job = await downloadJSON(page, '#cam-job-download')
  expect(job.operations[0].kind).toBe('relief')
  expect(job.stock.width).toBe(60)
  const report: CamPlan = await downloadJSON(page, '#cam-download')
  await expect(page.locator('#cam-results')).toContainText('Excess stock')
  expect(report.rest_mm3).toBeGreaterThan(0)
  expect(report.path.moves.some((m) => m.z < 26 - job.stock.depth)).toBeTruthy()
  expect(report.removed + report.remaining).toBeCloseTo(60 * 60 * job.stock.depth)
  expect(
    report.preview
      .trim()
      .split('\n')
      .every((line) => /^\(.*\)$/.test(line)),
  ).toBeTruthy()
  const total = report.path.moves.length - 1
  const position = page.locator('#cam-position')
  await expect(position).toContainText(total + ' / ' + total)
  await page.locator('#cam-play').click()
  await expect(page.locator('#cam-play')).toHaveText('Pause')
  await expect(position).not.toContainText(total + ' / ' + total)
  await page.locator('#cam-step').press('Home')
  await expect(position).toContainText('1 / ' + total)
  await expect(page.locator('#cam-play')).toHaveText('Play')
  const width = page.locator('#cam-form [name=stock_width]')
  await width.fill('20')
  await expect(page.locator('#cam-download')).toHaveCount(0)
  await expect(page.locator('#cam-canvas')).toHaveCount(0)
  await page.locator('#cam-generate').click()
  await expect(page.locator('#cam-error')).toContainText('does not fit stock')
  await width.fill('60')
  await page.locator('#cam-generate').click()
  await expect(page.locator('#cam-error')).toBeEmpty()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await saved()).toBe(before)
})

const capabilities = [
  { name: 'Milling', command: 'pocket', options: ['face', 'pocket', 'drill'] },
  { name: 'Turning', command: 'turn', options: ['turn', 'turn-face', 'groove', 'turn-drill'] },
  { name: 'Sheet Cutting', command: 'sheet', options: ['sheet', 'sheet-profile', 'sheet-trace'] },
]
for (const { name, options } of capabilities) {
  test(`${name} generates and exports every blank-stock operation offline`, async ({ page }) => {
    await switchWorkspace(page, 'Manufacturing')
    const selector = page.locator('#cam-operation')
    await tab(page, name).click()
    for (const other of capabilities) {
      await expect(page.locator('#tools [data-act=cam-' + other.command + ']')).toHaveCount(
        name === other.name ? 1 : 0,
      )
    }
    for (const op of options) {
      await page.locator('#tools [data-act=cam-' + op + ']').click()
      await expect(selector).toHaveValue(op)
      expect(await operations(page)).toEqual(options)
      await expect(page.locator('#cam-download')).toHaveCount(0)
      await page.locator('#cam-generate').click()
      await expect(page.locator('#cam-error'), op).toBeEmpty()
      await expect(page.locator('#cam-canvas'), op).toBeVisible()
      const job = await downloadJSON(page, '#cam-job-download')
      expect(job.operations[0].kind, op).toBe(op === 'sheet' ? 'cutout' : op.replace(/^(turn|sheet)-/, ''))
      const report: CamPlan = await downloadJSON(page, '#cam-download')
      expect(report.removed, op).toBeGreaterThan(0)
      expect(report.bands.length > 0, op).toBe(name === 'Turning')
      expect(report.path.moves[0].kind).toBe('start')
      await page.keyboard.press('Escape')
    }
  })
}

test('Create toolpath follows the active capability after generating a different job', async ({ page }) => {
  await switchWorkspace(page, 'Manufacturing')
  await expect(page.locator('#tools [data-act=cam-relief]')).toBeDisabled()
  const selector = page.locator('#cam-operation')
  for (const { name, command, options } of capabilities) {
    await tab(page, name).click()
    await page.getByRole('button', { name: 'Create toolpath', exact: true }).click()
    await expect(selector).toHaveValue(command)
    expect(await operations(page)).toEqual(options)
    await page.locator('#cam-generate').click()
    await expect(page.locator('#cam-canvas')).toBeVisible()
    await selector.selectOption(options[options.length - 1])
    await expect(page.locator('#cam-download')).toHaveCount(0)
    await page.keyboard.press('Escape')
  }
  await page.setViewportSize({ width: 390, height: 740 })
  await tab(page, 'Milling').click()
  await page.locator('#tools [data-act=cam-pocket]').click()
  await page.locator('#cam-generate').click()
  await expect(page.locator('#cam-canvas')).toBeInViewport({ ratio: 0.95 })
  expect(await page.getByRole('dialog').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
})

test('Simulation reviews, plays and exports the last generated toolpath', async ({ page }) => {
  await switchWorkspace(page, 'Manufacturing')
  const simulation = tab(page, 'Simulation')
  const actions = ['cam-review', 'cam-play', 'cam-job-download', 'cam-download']
  await simulation.click()
  await expect(page.locator('.cam-status')).toContainText('Generate a toolpath')
  for (const action of actions) await expect(page.locator('#tools [data-act=' + action + ']')).toBeDisabled()
  await tab(page, 'Milling').click()
  await page.locator('#tools [data-act=cam-pocket]').click()
  const step = page.locator('#cam-form [name=step_down]')
  await step.fill('0.5')
  await page.locator('#cam-generate').click()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  const job = await downloadJSON(page, '#cam-job-download')
  const report = await downloadJSON(page, '#cam-download')
  expect(job.operations[0].step_down).toBe(0.5)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Create toolpath', exact: true }).click()
  await expect(step).toHaveValue('0.5')
  await page.keyboard.press('Escape')
  await simulation.click()
  await expect(page.locator('.cam-status')).toHaveText('Milling · Pocket milling')
  for (const action of actions) await expect(page.locator('#tools [data-act=' + action + ']')).toBeEnabled()
  expect(await downloadJSON(page, '#tools [data-act=cam-job-download]')).toEqual(job)
  expect(await downloadJSON(page, '#tools [data-act=cam-download]')).toEqual(report)
  await page.locator('#tools [data-act=cam-review]').click()
  await expect(page.locator('#cam-operation')).toHaveValue('pocket')
  await expect(step).toHaveValue('0.5')
  await expect(page.locator('#cam-canvas')).toBeVisible()
  await expect(page.locator('#cam-play')).toHaveText('Play')
  expect(await downloadJSON(page, '#cam-download')).toEqual(report)
  await page.keyboard.press('Escape')
  await page.locator('#tools [data-act=cam-play]').click()
  await expect(page.locator('#cam-play')).toHaveText('Pause')
  await page.locator('#cam-step').press('Home')
  await expect(page.locator('#cam-play')).toHaveText('Play')
  await expect(page.locator('#cam-position')).toContainText('1 / ' + (report.path.moves.length - 1))
  await page.keyboard.press('Escape')
  await switchWorkspace(page, 'Model')
  await tab(page, 'Insert').click()
  await page.getByRole('button', { name: 'Block', exact: true }).click()
  await page.getByRole('button', { name: 'Accept', exact: true }).click()
  await switchWorkspace(page, 'Manufacturing')
  await simulation.click()
  for (const action of actions) await expect(page.locator('#tools [data-act=' + action + ']')).toBeDisabled()
  await page.setViewportSize({ width: 390, height: 740 })
  await expect(page.locator('.cam-status')).toBeInViewport({ ratio: 1 })
})

test('Manufacturing shares the Model camera and reopens with the original part after closing all views', async ({
  page,
}) => {
  await openProject(page, { ...empty(), name: 'Workpiece', features: [feature({ name: 'Stock' })] })
  await page.locator('#cube [data-view=Top]').click()
  await expect(page.locator('#view-name')).toHaveText('Top')
  await switchWorkspace(page, 'Manufacturing')
  await expect(page.locator('#view-name')).toHaveText('Top')
  const close = async (name: string) => {
    await page.getByRole('button', { name: 'Switch workspace' }).click()
    await page
      .locator('#menu')
      .getByRole('button', { name: 'Close ' + name, exact: true })
      .click()
  }
  await close('Manufacturing')
  await expect(page.getByRole('tab', { name: 'Model', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#view-name')).toHaveText('Top')
  await switchWorkspace(page, 'Manufacturing')
  await close('Model')
  await close('Assemble')
  await expect(page.locator('#scene')).toBeVisible()
  await close('Manufacturing')
  await expect(page.locator('#scene')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await expect(page.locator('#scene')).toBeVisible()
  await expect(page.locator('#tools [data-act=cam-relief]')).toBeEnabled()
  await expect(page.locator('#tree')).toContainText('Stock')
})
