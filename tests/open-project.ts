import { expect, type Page } from '@playwright/test'
import type { Project } from '../src/project.ts'

export async function openProject(page: Page, doc: Project) {
  await page.locator('#open').setInputFiles({
    name: doc.name + '.bloodform',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(JSON.stringify(doc)),
  })
  await expect(page.locator('#doc-name')).toHaveText(doc.name)
}

export const workspacePicker = (page: Page) => page.locator('[data-menu=workspaces]')

export async function switchWorkspace(page: Page, name: 'Model' | 'Assemble' | 'Manufacturing') {
  const picker = workspacePicker(page)
  await picker.click()
  await page.locator('#menu').getByRole('button', { name, exact: true }).click()
  await expect(picker.locator('span')).toHaveText(name)
}
