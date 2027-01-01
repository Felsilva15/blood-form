import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { switchWorkspace } from './open-project.ts'

const action = (page: Page, name: string) => page.locator(`[data-lab="${name}"]`)
const editor = (page: Page) => page.getByRole('textbox', { name: 'Request JSON' })
const output = (page: Page) => page.locator('#lab-result')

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
})

test('router panels retain tabs, while laser and plasma jobs report pierces', async ({ page }) => {
  await page.locator('[data-act=cam-router]').click()
  const request = await download(page, 'export')
  await action(page, 'run').click()
  await expect(output(page).locator('.lab-piece')).toHaveCount(2)
  await expect(output(page).locator('.lab-waste').first()).toBeVisible()
  const review = JSON.parse(await download(page, 'download'))
  expect(review.placements[1]).toMatchObject({ sheet: 1, x: 56, y: 6 })
  expect(review.stock[0].removed).toBeGreaterThan(2000)
  expect(review.moves.filter((m: { kind: string }) => m.kind === 'tab')).toHaveLength(16)
  for (const beam of ['laser', 'plasma']) {
    await action(page, beam).click()
    await expect(editor(page)).toHaveValue(new RegExp(beam))
    await action(page, 'run').click()
    const result = JSON.parse(await download(page, 'download'))
    expect(result.moves.some((m: { kind: string }) => m.kind === 'pierce')).toBe(true)
    expect(result.moves.some((m: { kind: string }) => m.kind === 'plunge')).toBe(false)
  }
  await page
    .locator('#lab-file')
    .setInputFiles({ name: 'router.json', mimeType: 'application/json', buffer: Buffer.from(request) })
  await expect(editor(page)).toHaveValue(request)
  await action(page, 'run').click()
  expect(JSON.parse(await download(page, 'download'))).toEqual(review)
  await editor(page).fill(JSON.stringify({ ...JSON.parse(request), tab: 0 }))
  await expect(action(page, 'download')).toBeDisabled()
  await action(page, 'run').click()
  await expect(output(page)).toContainText(/tab/i)
  await expect(output(page).locator('svg')).toHaveCount(0)
})

test('wire EDM displays both guide paths, compares skims and rejects travel outside the envelope', async ({
  page,
}) => {
  await page.locator('[data-act=cam-wire]').click()
  const request = JSON.parse(await editor(page).inputValue())
  await action(page, 'run').click()
  await expect(output(page).locator('polyline')).toHaveCount(2)
  const replay = JSON.parse(await download(page, 'download'))
  expect(replay.taper).toBeGreaterThan(0)
  await expect(output(page)).toContainText('Unthread in place')
  expect(replay.moves.filter((m: { kind: string }) => m.kind === 'unthread')).toHaveLength(3)
  expect(replay.moves.at(-1)).toMatchObject({ kind: 'unthread', pass: 2 })
  expect(replay.moves.some((m: { kind: string }) => m.kind === 'lead_out')).toBe(false)
  expect(replay.passes.map((p: { allowance: number }) => p.allowance)).toEqual([0.2, 0.05, 0])
  await action(page, 'vertical').click()
  await action(page, 'run').click()
  const vertical = JSON.parse(await download(page, 'download'))
  expect(vertical.taper).toEqual(0)
  for (const move of vertical.moves) expect([move.x, move.y]).toEqual([move.u, move.v])
  await editor(page).fill(JSON.stringify({ ...request, thread: { x: 25, y: 18 } }))
  await action(page, 'run').click()
  await expect(output(page)).toContainText(/bridge/i)
  await expect(action(page, 'download')).toBeDisabled()
  request.travel.width = 37
  await editor(page).fill(JSON.stringify(request))
  await action(page, 'run').click()
  await expect(output(page)).toContainText(/travel/i)
  await expect(action(page, 'download')).toBeDisabled()
})
