import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { openProject } from './open-project.ts'
import { empty, feature, readProject } from '../src/project.ts'

for (const bore of [false, true])
  test('edit and reload a threaded ' + (bore ? 'bushing' : 'shaft'), async ({ page }) => {
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    const project = empty()
    project.name = 'Threaded adapter'
    project.features = [feature({ name: 'Body', shape: bore ? 8 : 1, width: 22, length: 12, depth: 18 })]
    await openProject(page, project)
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    const spin = (name: string) => page.getByRole('spinbutton', { name, exact: true })
    await click('Search commands')
    await page.getByPlaceholder('Search tools…').fill('Thread')
    await click('Thread')
    const surface = page.getByRole('combobox', { name: 'Thread surface' })
    await surface.selectOption('1')
    if (!bore) {
      // Changing another dimension must not silently switch back to external.
      const accept = page.getByRole('button', { name: 'Accept', exact: true })
      await expect(accept).toBeDisabled()
      await spin('Pitch').fill('2.5')
      await expect(surface).toHaveValue('1')
      await expect(accept).toBeDisabled({ timeout: 1000 })
      await surface.selectOption('0')
    }
    await spin('Pitch').fill('0.5')
    await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeDisabled()
    await spin('Pitch').fill('2.5')
    await spin('Turns').fill('3.5')
    await spin('Root flat').fill('0.3')
    await spin('Radial depth').fill('1.1')
    if (bore) await click('Left hand')
    await click('Accept')
    const row = page.locator('#tree .row').last()
    await expect(row).toContainText('Thread 1')
    await page.reload()
    await expect(page.locator('#loading')).toBeHidden()
    await row.dblclick()
    await expect(spin('Pitch')).toHaveValue('2.5')
    await spin('Starting offset').fill('3')
    await click('Accept')
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
    expect(readProject(await readFile(await file.path(), 'utf8')).features.at(-1)).toMatchObject({
      shell_kind: 29,
      pitch: 2.5,
      turns: 3.5,
      thickness: 1.1,
      second: 0.3,
      z: 3,
      open_face: bore ? 1 : 0,
      reverse: bore,
    })
  })
