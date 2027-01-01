import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test('turn a stepped profile, inspect chuck grip and reject an unsupported bar advance', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  const form = page.locator('#cam-manager-form')
  const run = form.locator('[data-manager=generate]')
  const job = {
    machine: 'lathe',
    stock: { radius: 16, depth: 60 },
    clearance: 4,
    review: true,
    tool: { diameter: 2, flute: 36, feed: 160, plunge: 70 },
    chuck: {
      front: -40,
      grip: 10,
      grip_radius: 16,
      jaw_radius: 24,
      body_radius: 30,
      body_length: 15,
      advance: 3,
    },
    operations: [
      {
        kind: 'turn-profile',
        profile: [
          { x: 8, length: 10 },
          { x: 10, length: 8 },
          { x: 12, length: 12 },
        ],
        section_limit: 120,
        step_down: 2,
      },
    ],
  }
  await page.locator('#cam-import').setInputFiles({
    name: 'turned-profile.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(job)),
  })
  const profile = form.locator('[name=profile]')
  await expect(profile).toBeVisible()
  await profile.fill('8,10\n11,8\n12,12')
  await run.click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  await expect(page.locator('#cam-canvas')).toBeVisible()
  const pending = page.waitForEvent('download')
  await page.locator('#cam-download').click()
  const report = JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  expect(report.bands[1].outer).toEqual(11)
  expect(report.setup.job.operations[0].section_limit).toEqual(120)
  expect(report.setup.job.chuck).toEqual(job.chuck)
  await form.locator('summary').filter({ hasText: 'Tool ·' }).click()
  await form.locator('[name="tool.nose_radius"]').fill('0.4')
  await run.click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  const sheet = page.waitForEvent('download')
  await page.locator('#cam-review-sheet').click()
  const html = await readFile(await (await sheet).path(), 'utf8')
  expect(html).toContain('radial uncertainty')
  expect(html).toContain('Active grip')
  expect(html).toContain('Z -43')
  expect(html).toContain('Z -53')
  await form.locator('summary').filter({ hasText: 'Setup ·' }).click()
  await form.locator('[name="chuck.advance"]').fill('14')
  await run.click()
  await expect(page.locator('#cam-manager-error')).toContainText(/grip/i)
  await expect(page.locator('#cam-canvas')).toHaveCount(0)
})

test('reopen the linked CAD shaft and regenerate both tools', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, readProject(await readFile('examples/cam/turning-shaft.bloodform', 'utf8')))
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  await page.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  const saved = page.waitForEvent('download')
  await page.locator('#cam-download').click()
  const report = JSON.parse(await readFile(await (await saved).path(), 'utf8'))
  expect(report.setup.job.operations[0].target).toBe('Shaft')
  expect(report.tooling).toHaveLength(2)
  expect(report.turning_bound).toBeGreaterThan(0)
})

test('inspect a rounded bore and wide groove with geometric grip checked after each pass', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  const form = page.locator('#cam-manager-form')
  await page.locator('#cam-import').setInputFiles('examples/cam/turning-inserts.json')
  await expect(form.locator('[data-manager="select:2"]')).toContainText('Groove')
  const run = form.locator('[data-manager=generate]')
  await run.click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  const review = page.locator('.review-details')
  await review.locator('summary').click()
  await expect(review).toContainText('Active grip')
  await expect(review).toContainText('after 10 cutting passes')
  await expect(review).toContainText('Bar end Z -60')
  await form.locator('summary').filter({ hasText: 'Setup ·' }).click()
  await form.locator('[name="chuck.advance"]').fill('0')
  await run.click()
  await expect(page.locator('#cam-manager-error')).toContainText(/jaw/)
  await expect(page.locator('#cam-canvas')).toHaveCount(0)
})
