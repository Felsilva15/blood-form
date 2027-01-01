import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

const action = (page: Page, name: string) => page.locator(`[data-lab="${name}"]`)

async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download')
  await action(page, name).click()
  return readFile(await (await pending).path(), 'utf8')
}

test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('#tools').getByRole('tab', { name: 'Simulation', exact: true }).click()
  await page.locator('[data-act=cam-channels]').click()
})

test('a two-channel transfer keeps both spindle identities and includes the cutoff kerf', async ({
  page,
}) => {
  const editor = page.getByRole('textbox', { name: 'Request JSON' })
  const request = await editor.inputValue()
  await expect(action(page, 'download')).toBeDisabled()
  expect(await download(page, 'export')).toEqual(request)
  await action(page, 'run').click()
  await expect(page.locator('#lab-result [role=alert]')).toHaveCount(0)
  await expect(page.locator('#lab-result .lab-block')).toHaveCount(4)
  const result = JSON.parse(await download(page, 'download'))
  expect(result.parts).toEqual(1)
  expect(result.seconds).toEqual(4)
  expect(result.trace[1]).toMatchObject({ main: 1, sub: 1 })
  expect(result.trace[2]).toMatchObject({ main: 1, sub: 2, remaining: 99, exposed: 9 })
  const bad = JSON.parse(request)
  bad.guide = 25
  await editor.fill(JSON.stringify(bad))
  await expect(page.locator('#lab-result')).toBeHidden()
  await expect(action(page, 'download')).toBeDisabled()
  await action(page, 'run').click()
  await expect(page.locator('#lab-result')).toContainText(/guide/i)
  await expect(editor).toHaveValue(JSON.stringify(bad))
  await page
    .locator('#lab-file')
    .setInputFiles({ name: 'cycle.json', mimeType: 'application/json', buffer: Buffer.from(request) })
  await expect(editor).toHaveValue(request)
  await action(page, 'run').click()
  expect(JSON.parse(await download(page, 'download'))).toEqual(result)
  await action(page, 'close').click()
  await expect(editor).toBeHidden()
})

test('invalid channel JSON and stale events cannot produce a review on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  const editor = page.getByRole('textbox', { name: 'Request JSON' })
  const request = await editor.inputValue()
  await page.locator('#lab-file').setInputFiles({
    name: 'cycle.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"events":[{"invented":42}]}'),
  })
  await expect(page.locator('#lab-result')).toContainText('Unknown field')
  await expect(editor).toHaveValue(request)
  await editor.fill('{"radius":1,"radius":2}')
  await action(page, 'run').click()
  await expect(page.locator('#lab-result')).toContainText('Duplicate field')
  await expect(action(page, 'download')).toBeDisabled()
  await action(page, 'reset').click()
  await expect(editor).toHaveValue(request)
  await action(page, 'run').click()
  await expect(page.locator('#lab-result table').first().locator('tbody tr')).toHaveCount(4)
  expect(await page.locator('#lab-form').evaluate((f) => f.scrollWidth - f.clientWidth)).toBeLessThanOrEqual(
    1,
  )
})

test('imported turning and cross drilling retain the program revision and released body', async ({
  page,
}) => {
  await page.locator('#lab-file').setInputFiles('examples/cam/channel-cell.json')
  await expect(page.getByRole('textbox', { name: 'Request JSON' })).toHaveValue(/bushing/)
  await action(page, 'run').click()
  await expect(page.locator('#lab-result')).toContainText('Cross holes')
  const result = JSON.parse(await download(page, 'download'))
  expect(result.holes).toHaveLength(1)
  expect(result.bodies).toHaveLength(2)
  for (const cut of result.trace.filter((r: { kind: string }) => r.kind === 'turn' || r.kind === 'cross')) {
    expect(cut.revision).toBeTruthy()
    expect(cut.moves).toBeGreaterThan(0)
  }
})

test('shared-frame turret clearance catches a collision between displayed moves offline', async ({
  page,
}) => {
  await action(page, 'turrets').click()
  const editor = page.getByRole('textbox', { name: 'Request JSON' })
  const q = JSON.parse(await readFile('examples/cam/channel-turrets.json', 'utf8'))
  expect(JSON.parse(await editor.inputValue())).toEqual(q)
  await action(page, 'run').click()
  const result = page.locator('#lab-result')
  await expect(result).toContainText('Closest approach')
  await expect(result).toContainText('turret / turret')
  await expect(result).toContainText('8.75')
  const r = JSON.parse(await download(page, 'download'))
  expect(r.qualified).toBe(false)
  expect(r.clearances[0].gap).toBe(1)
  q.turrets[1].y = 5.9
  await editor.fill(JSON.stringify(q))
  await expect(result).toBeHidden()
  await action(page, 'run').click()
  await expect(result.locator('[role=alert]')).toContainText(/5.*6.*turret.*8.75/)
  await expect(action(page, 'download')).toBeDisabled()
  await page.locator('#lab-file').setInputFiles('examples/cam/channel-turrets.json')
  await action(page, 'run').click()
  await expect(result).toContainText('Closest approach')
})
