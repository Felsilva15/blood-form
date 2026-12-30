import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { openProject } from './open-project.ts'
import { extrusion } from './fixtures.ts'
import { feature } from '../src/project.ts'

for (const name of ['Move face', 'Replace face']) {
  test(name + ' uses a face pick and reopens its linked editor after save', async ({ page }) => {
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const distance = page.getByRole('spinbutton', { name: 'Distance', exact: true })
    const target = page.locator('#properties [data-key="reference_b"]')
    async function search() {
      await button('Search commands').click()
      await page.getByPlaceholder('Search tools…').fill(name)
      await button(name).click()
    }
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
    await expect(page.locator('#loading')).toBeHidden()
    const doc = extrusion()
    if (name === 'Replace face') {
      doc.features.push(
        feature({ name: 'Datum A', datum: 1, z: 45 }),
        feature({ name: 'Datum B', datum: 1, z: 54 }),
      )
    }
    await openProject(page, doc)
    await search()
    await expect(page.locator('#toast')).toContainText('one planar face')
    if (name === 'Replace face') await button('Toggle reference planes').click()
    await page.locator('#cube [data-view=Top]').click()
    await expect(page.locator('#view-name')).toHaveText('Top')
    const work = await page.locator('#work').boundingBox()
    await page.mouse.click(work!.x + work!.width / 2 + 35, work!.y + work!.height / 2 + 15)
    await expect(page.locator('#message')).toContainText('Face selected')
    await search()
    await expect(page.locator('#properties')).toContainText('Extrude 1 · Top face')
    if (name === 'Move face') {
      await distance.fill('-51')
      await expect(button('Accept')).toBeDisabled()
      await distance.fill('-5.8')
    } else {
      await expect(target).toHaveValue('4')
      await target.selectOption({ label: 'Datum A' })
    }
    await button('Accept').click()
    await expect(page.locator('#tree .row').last()).toContainText(name + ' 1')
    await expect(page.locator('#details')).toContainText('144 cm³')
    await page.reload()
    await page.locator('#tree .row').last().dblclick()
    if (name === 'Move face') expect(Number(await distance.inputValue())).toBe(-5.8)
    else await expect(target).toHaveValue('3')
    await page.keyboard.press('Escape')
    await expect(page.locator('#tree .row')).toHaveCount(doc.features.length + 1)
  })
}
