import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

test('polyline constraints preview, diagnose conflicts, persist and remove offline', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const sketch = feature({
    name: 'Sketch 1',
    sketch: true,
    shape: 4,
    width: 20,
    length: 10,
    path: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 0, y: 10 },
    ],
  })
  await openProject(page, {
    ...empty(),
    name: 'Constraints',
    features: [sketch, feature({ profile: 1, depth: 5 })],
  })
  await button('Sketch 1').dblclick()
  await button('Horizontal').click()
  const edge = page.getByLabel('Constraint edge')
  await edge.selectOption('1')
  await button('Vertical').click()
  await edge.selectOption('2')
  await button('Horizontal').click()
  await edge.selectOption('3')
  await button('Vertical').click()
  await edge.selectOption('0')
  await page.getByLabel('Edge length').fill('30')
  await button('Set length').click()
  await expect(page.locator('#details')).toContainText('1.5 cm³')
  await button('Vertical').click()
  await expect(page.locator('#error')).toContainText('constraint')
  await expect(button('Accept')).toBeDisabled()
  await button('Horizontal').click()
  await button('Accept').click()
  await page.reload()
  await button('Sketch 1').dblclick()
  await expect(page.locator('#details')).toContainText('1.5 cm³')
  await button('Remove constraint 5').click()
  await expect(page.locator('#details')).toContainText('1 cm³')
  await button('Accept').click()
})
