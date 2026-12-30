import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

for (const assembly of [true, false])
  test(
    'principal inertia leaves ' + (assembly ? 'assembly' : 'part') + ' and defaults unchanged',
    async ({ page }) => {
      await page.context().setOffline(true)
      await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
      await expect(page.locator('#loading')).toBeHidden()
      const block = feature({ width: 40, length: 20, depth: 10 })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const saved = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
      await openProject(page, {
        ...empty(),
        name: 'Rotor',
        start_in_assembly: assembly,
        features: assembly ? [] : [block],
        ...(assembly
          ? {
              components: [{ name: 'Member', material: 'Steel' as const, features: [block] }],
              instances: [{ component: 1, x: 0, y: 0, z: 0, angle: 30 }],
            }
          : {}),
      })
      const original = await saved()
      const title = 'Principal moments of inertia'
      await expect(button(title)).toHaveCount(0)
      await button('Search commands').click()
      await page.getByLabel('Search tools').fill(title)
      await button(title).click()
      const report = page.getByRole('dialog')
      await expect(report).toContainText(assembly ? '62.8000 g' : '21.6000 g')
      await expect(report).toContainText('Gyration radius6.4550 mm')
      await expect(report).toContainText('Moment 3')
      await button('Done').click()
      await expect(report).not.toBeVisible()
      expect(await saved()).toBe(original)
    },
  )
