import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { feature, empty } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true })

async function search(page: Page) {
  await button(page, 'Search commands').click()
  await page.getByLabel('Search tools').fill('Accessibility analysis')
}

async function fixture(page: Page) {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, {
    ...empty(),
    name: 'Tool clearance',
    features: [
      feature({ name: 'Deck', width: 40, length: 30, depth: 4 }),
      feature({ name: 'Post', width: 10, length: 10, z: 4, depth: 8 }),
      feature({ name: 'Roof <A>', width: 24, length: 20, z: 12, depth: 3 }),
      feature({ name: 'Side approach', datum: 4, dir_x: 1, dir_z: 0 }),
      feature({ name: 'Suppressed', datum: 4, hidden: true }),
    ],
  })
}

test('tool accessibility reports occluded deck and wall areas from search without changing the part', async ({
  page,
}) => {
  await fixture(page)
  await expect(page.locator('#tools')).not.toContainText('Accessibility analysis')
  const before = await saved(page)
  await search(page)
  await button(page, 'Accessibility analysis').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Accessibility analysis' })).toBeVisible()
  await expect(select(page, 'Tool comes from').locator('option:checked')).toHaveText('World Z')
  await expect(select(page, 'Tool comes from').locator('option')).toHaveCount(5)
  await expect(dialog).toContainText(/Clear\s*1,200\.0000 mm²/)
  await expect(dialog).toContainText(/Blocked\s*380\.0000 mm²/)
  await expect(dialog).toContainText(/Blocked side walls\s*320\.0000 mm²/)
  await expect(dialog).toContainText('Deck → Roof <A> · 8.0000 mm')
  await expect(dialog).toContainText('Post → Roof <A>')
  await select(page, 'Sense').selectOption('reverse')
  await expect(dialog).not.toContainText('Deck → Roof')
  await button(page, 'Analyze').click()
  await expect(dialog).toContainText('Roof <A> → Deck')
  await button(page, 'Done').click()
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toEqual(before)
  await switchWorkspace(page, 'Assemble')
  await search(page)
  await expect(button(page, 'Accessibility analysis')).toHaveCount(0)
})

test('the selected approach axis, custom vector and invalid inputs keep independent results', async ({
  page,
}) => {
  await fixture(page)
  await button(page, 'Side approach').click()
  const before = await saved(page)
  await search(page)
  await button(page, 'Accessibility analysis').click()
  const dialog = page.getByRole('dialog')
  const approach = select(page, 'Tool comes from')
  await expect(approach.locator('option:checked')).toHaveText('Side approach')
  await expect(dialog).toContainText(/Projected area\s*260\.0000 mm²/)
  await expect(dialog).toContainText(/Blocked\s*0\.0000 mm²/)
  await expect(page.getByLabel('Direction Z', { exact: true })).toBeHidden()
  await approach.selectOption({ label: 'Custom vector' })
  const z = page.getByLabel('Direction Z', { exact: true })
  await z.fill('0')
  await button(page, 'Analyze').click()
  await expect(dialog.getByRole('alert')).toContainText('nonzero')
  await expect(dialog).not.toContainText('Projected area')
  await z.fill('3')
  await button(page, 'Analyze').click()
  await expect(dialog.getByRole('alert')).toBeEmpty()
  await expect(dialog).toContainText(/Blocked\s*380\.0000 mm²/)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toEqual(before)
})
