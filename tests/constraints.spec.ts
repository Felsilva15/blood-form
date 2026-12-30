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

test('sketch search drives and replaces signed dimensions on the chosen edges', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const edge = page.getByLabel('Constraint edge')
  const other = page.getByLabel('Second edge')
  const dialog = page.getByRole('dialog')
  const list = page.getByRole('list', { name: 'Sketch constraints' })
  const choose = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button('Constraint · ' + name).click()
  }
  const dimension = async (name: string, value: string) => {
    await choose(name)
    await dialog.getByLabel(name).fill(value)
    await dialog.getByRole('button', { name: 'Apply' }).click()
  }
  const sketch = feature({
    name: 'Taper',
    sketch: true,
    shape: 4,
    width: 20,
    length: 11,
    path: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 18, y: 10 },
      { x: 1, y: 11 },
    ],
  })
  await openProject(page, {
    ...empty(),
    name: 'Trapezoid',
    features: [sketch, feature({ profile: 1, depth: 5 })],
  })
  await page.locator('#find').click()
  await expect(button('Constraint · Angle between edges')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await button('Taper').dblclick()
  await button('Pin start').click()
  await edge.selectOption('1')
  await button('Pin start').click()
  await edge.selectOption('0')
  await dimension('Angle between edges', '90')
  await expect(list).toContainText('Angle 1–2 to 2–3')
  await edge.selectOption('2')
  await other.selectOption('0')
  await dimension('Point to line distance', '12')
  await button('Parallel').click()
  await dimension('Edge length ratio', '0.8')
  await expect(list.locator('li')).toHaveCount(6)
  await expect(page.locator('#details')).toContainText('1.08 cm³')
  await choose('Edge length ratio')
  await expect(dialog.getByLabel('Edge length ratio')).toHaveValue('0.8')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await dimension('Edge length ratio', '0')
  await expect(page.locator('#error')).toContainText('constraint')
  await expect(button('Accept')).toBeDisabled()
  await expect(page.locator('#details')).toContainText('1.08 cm³')
  await dimension('Edge length ratio', '0.5')
  await expect(list.locator('li')).toHaveCount(6)
  await expect(page.locator('#details')).toContainText('0.9 cm³')
  await button('Accept').click()
  await page.reload()
  await button('Taper').dblclick()
  await expect(page.locator('#details')).toContainText('0.9 cm³')
  await expect(list).toContainText('Ratio 3–4 / 1–2 · 0.5')
  await button('Remove constraint 6').click()
  await expect(list.locator('li')).toHaveCount(5)
  await button('Accept').click()
})

test('reflection and collinearity respect non-adjacent edges of a notched sketch', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const sketch = feature({
    name: 'Notch',
    sketch: true,
    shape: 4,
    width: 12,
    length: 9,
    path: [
      { x: -6, y: -6 },
      { x: 6, y: -6 },
      { x: 0, y: 0 },
      { x: 0, y: 3 },
      { x: -2, y: 3 },
      { x: -2, y: 0 },
      { x: -4, y: 0 },
      { x: -4, y: 2.9 },
      { x: -6, y: 3 },
    ],
  })
  await openProject(page, {
    ...empty(),
    name: 'Notch test',
    features: [sketch, feature({ profile: 1, depth: 5 })],
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const list = page.getByRole('list', { name: 'Sketch constraints' })
  const choose = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await page.getByLabel('Search tools').press('Enter')
  }
  await button('Notch').dblclick()
  await page.getByLabel('Second edge').selectOption('2')
  await choose('Symmetry about edge')
  await expect(list).toContainText('Mirror 1–2 about 3–4')
  await page.getByLabel('Constraint edge').selectOption('3')
  await page.getByLabel('Second edge').selectOption('7')
  await choose('Collinear edges')
  await expect(list).toContainText('Collinear 4–5, 8–9')
  await choose('Horizontal distance')
  await page.getByLabel('Horizontal distance').fill('-2')
  await page.getByLabel('Horizontal distance').press('Enter')
  await expect(list).toContainText('ΔX 4–5 · -2')
  await button('Accept').click()
  await page.reload()
  await button('Notch').dblclick()
  await expect(list.locator('li')).toHaveCount(3)
})

test('diagnostics list local dependencies without editing or closing the sketch', async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  const sketch = feature({
    name: 'Triangle',
    sketch: true,
    shape: 4,
    path: [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 4 },
    ],
    constraints: [
      { kind: 5, a: 0 },
      { kind: 5, a: 1 },
      { kind: 1, a: 0, b: 1 },
      { kind: 3, a: 1, b: 2, value: 4 },
      { kind: 3, a: 2, b: 0, value: 5 },
    ],
  })
  await openProject(page, { ...empty(), name: 'Rank test', features: [sketch] })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Triangle').dblclick()
  const report = page.getByRole('dialog')
  const show = async () => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill('degrees of freedom')
    await page.getByLabel('Search tools').press('Enter')
    await expect(report).toContainText('Constraint diagnostics')
  }
  await show()
  await expect(report).toContainText('Degrees of freedom0')
  await expect(report).toContainText('Independent equations6 / 7')
  await expect(report).toContainText('Redundant · #3 Horizontal 1–2')
  await button('Done').click()
  await expect(page.getByRole('list', { name: 'Sketch constraints' }).locator('li')).toHaveCount(5)
  await button('Remove constraint 3').click()
  await button('Remove constraint 2').click()
  await show()
  await expect(report).toContainText('Degrees of freedom2')
  await expect(report).toContainText('Whole-sketch motions1')
  await expect(report).toContainText('Internal motions1')
  await expect(report).toContainText('No dependent constraints')
  await page.keyboard.press('Escape')
  await button('Accept').click()
})
