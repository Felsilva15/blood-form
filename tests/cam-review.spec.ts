import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

test('stock playback, checkpoints, printable sheet and verified offline review packet', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const part = readProject(await readFile('examples/cam/linked-plate.bloodform', 'utf8'))
  await openProject(page, part)
  await switchWorkspace(page, 'Manufacturing')
  await page.locator('[data-act=cam-manager]').click()
  await page.locator('[data-manager=generate]').click()
  await expect(page.locator('#cam-manager-error')).toBeEmpty()
  await expect(page.locator('#cam-display')).toHaveValue('stock')
  const slider = page.locator('#cam-step')
  const jump = page.locator('#cam-jump')
  await jump.selectOption({ index: 2 })
  const index = Number(await slider.inputValue())
  await page.locator('#cam-prev').click()
  expect(Number(await slider.inputValue())).toEqual(index - 1)
  await page.locator('#cam-next').click()
  expect(Number(await slider.inputValue())).toEqual(index)
  const canvas = page.locator('#cam-canvas')
  const pixels = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())
  const stock = await pixels()
  await page.locator('#cam-display').selectOption('path')
  expect(await pixels()).not.toEqual(stock)
  await page.locator('#cam-display').selectOption('residual')
  expect(await pixels()).not.toEqual(stock)
  const download = async (id: string) => {
    const wait = page.waitForEvent('download')
    await page.locator(id).click()
    return readFile(await (await wait).path(), 'utf8')
  }
  const sheet = await download('#cam-review-sheet')
  expect(sheet).toContain('Linked plate')
  expect(sheet).toContain('Mounts')
  expect(sheet).toContain('Simulation only')
  const packet = JSON.parse(await download('#cam-review-export'))
  expect(packet.features).toHaveLength(3)
  const upload = () =>
    page
      .locator('#cam-review-file')
      .setInputFiles({
        name: 'review.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(packet)),
      })
  await upload()
  await expect(page.getByText('Read-only review', { exact: false }).first()).toBeVisible()
  await expect(page.locator('#cam-review-export')).toHaveCount(0)
  packet.path.moves[1].x += 0.05
  await upload()
  await expect(page.locator('#cam-manager-error')).toContainText('Motion changed')
  await expect(canvas).toHaveCount(0)
  expect(errors).toEqual([])
})
