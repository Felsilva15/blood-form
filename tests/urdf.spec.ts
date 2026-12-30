import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'
import { openProject, switchWorkspace } from './open-project'

test('an offline assembly exports an SI robot package without affecting the saved design', async ({
  page,
}) => {
  const kernel = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const doc = readProject(new TextDecoder().decode(kernel.read(427, 3)))
  expect(doc.name).toBe('Damped guide carriage')
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#loading')).toBeHidden()
  await openProject(page, doc)
  const state = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  const before = await state()
  const command = page.getByRole('button', { name: 'Export URDF', exact: true })
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill('URDF')
  const download = page.waitForEvent('download')
  await command.click()
  const file = await download
  expect(file.suggestedFilename()).toBe(doc.name + '.urdf.zip')
  const bytes = await readFile(await file.path())
  expect(bytes.toString('latin1')).toContain('type="prismatic"')
  expect(bytes.toString('latin1')).toContain('robot.urdf')
  expect(await state()).toEqual(before)
  await switchWorkspace(page, 'Model')
  await page.locator('#find').click()
  await expect(command).toHaveCount(0)
})
