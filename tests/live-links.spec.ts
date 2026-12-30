import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { openProject } from './open-project.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click()
const current = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
const pose = { x: 0, y: 0, z: 0, angle: 0 }
const pin = { name: 'Pin', material: 'Brass' as const, features: [feature({ shape: 1, width: 5, depth: 9 })] }
const jack = {
  name: 'Jack',
  material: 'Steel' as const,
  features: [feature({ shape: 8, width: 12, length: 6, depth: 5 })],
  components: [pin],
  instances: [
    { ...pose, fixed: true },
    { ...pose, component: 1, parent: 1, mate: 2, travel: 2 },
  ],
}
const fixture = {
  ...empty(),
  name: 'Fixture',
  start_in_assembly: true,
  components: [jack],
  instances: [
    { ...pose, x: -10, component: 1 },
    { ...pose, x: 10, component: 1 },
  ],
}
async function search(page: Page, name: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(name)
  await button(page, name).click()
}
async function link(page: Page, target: string, save = false) {
  await search(page, 'Link component to tab')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption({ label: target })
  if (save) await page.getByLabel('Link duration').selectOption('saved')
  await button(page, 'Link all').click()
}
async function drive(page: Page, distance: number) {
  await button(page, 'Slider · 2 to 1').click()
  await page.getByRole('spinbutton', { name: 'Travel', exact: true }).fill(String(distance))
  await button(page, 'Accept').click()
}
async function rename(page: Page, name: string) {
  await button(page, 'Rename project').click()
  await page.locator('dialog[open] input').fill(name)
  await page.locator('dialog[open] input').press('Enter')
}
async function linkedFixture(page: Page, save = false) {
  await openProject(page, fixture)
  await button(page, 'Jack <1>').click()
  await search(page, 'Open subassembly')
  await expect(page.locator('#doc-name')).toHaveText('Jack')
  await tab(page, 'Fixture')
  await button(page, 'Jack <2>').click()
  await link(page, 'Jack · Tab 2', save)
  await expect(page.locator('dialog[open]')).toHaveCount(0)
}
test.beforeEach(async ({ page }) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
})
test('explicit subassembly links update accepted edits, keep poses and undo, save an offline snapshot', async ({
  page,
}) => {
  await linkedFixture(page)
  await search(page, 'Open linked tab')
  await drive(page, 6)
  await tab(page, 'Fixture')
  const doc = await current(page)
  expect(doc.components![0].instances![1].travel).toBe(6)
  expect(doc.instances).toEqual(fixture.instances)
  await page.locator('header [data-act=undo]').click()
  expect((await current(page)).components![0].instances![1].travel).toBe(2)
  await tab(page, 'Jack')
  await drive(page, 7)
  await tab(page, 'Fixture')
  expect((await current(page)).components![0].instances![1].travel).toBe(2)
  await page.locator('header [data-act=redo]').click()
  expect((await current(page)).components![0].instances![1].travel).toBe(6)
  await search(page, 'Refresh linked component')
  expect((await current(page)).components![0].instances![1].travel).toBe(7)
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const raw = await readFile(await download.path(), 'utf8')
  expect(raw).not.toContain('"links"')
  expect(readProject(raw).components?.[0].instances?.[1].travel).toBe(7)
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Fixture')
  await tab(page, 'Jack')
  await drive(page, 1)
  await tab(page, 'Fixture')
  expect((await current(page)).components![0].instances![1].travel).toBe(7)
})
test('refuse cycles, close an upstream tab and never match a same-name replacement', async ({ page }) => {
  await linkedFixture(page)
  await tab(page, 'Jack')
  await button(page, 'Pin <2>').click()
  await link(page, 'Fixture · Tab 1')
  await expect(page.locator('dialog[open] [role=alert]')).toContainText('cycle')
  await page.keyboard.press('Escape')
  expect((await current(page)).components![0].name).toBe('Pin')
  await button(page, 'Close Jack').click()
  await button(page, 'Close project').click()
  await expect(page.locator('#doc-name')).toHaveText('Fixture')
  await openProject(page, { ...empty(), ...jack, start_in_assembly: true })
  await drive(page, 8)
  await tab(page, 'Fixture')
  expect((await current(page)).components![0].instances![1].travel).toBe(2)
})
test('a live part survives renaming and unlink preserves its last active copy', async ({ page }) => {
  await openProject(page, { ...empty(), ...pin })
  await openProject(page, { ...empty(), ...jack, start_in_assembly: true })
  await button(page, 'Pin <2>').click()
  await link(page, 'Pin · Tab 1')
  await tab(page, 'Pin')
  await rename(page, 'Dowel')
  await tab(page, 'Jack')
  await expect(page.locator('#tree .row').last()).toHaveText('Dowel <2>')
  await search(page, 'Unlink component')
  await tab(page, 'Dowel')
  await rename(page, 'Locator')
  await tab(page, 'Jack')
  expect((await current(page)).components![0].name).toBe('Dowel')
})
test('after unlink, opening a copy cannot modify the former source tab', async ({ page }) => {
  await linkedFixture(page)
  await search(page, 'Unlink component')
  await button(page, 'Jack <1>').click()
  await search(page, 'Open subassembly')
  await drive(page, 5)
  await page.getByRole('tab', { name: 'Jack', exact: true }).first().click()
  expect((await current(page)).instances[1].travel).toBe(2)
  await tab(page, 'Fixture')
  expect((await current(page)).components![0].instances![1].travel).toBe(2)
})

test('Linked jack fixture reopens its archived source after closing it and restarting offline', async ({
  page,
}) => {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const project = readProject(new TextDecoder().decode(gallery.read(328, 3)))
  expect(project.name).toBe('Linked jack fixture')
  await openProject(page, project)
  await button(page, 'Jack <2>').click()
  await search(page, 'Open subassembly')
  await tab(page, project.name)
  await button(page, 'Jack <3>').click()
  await link(page, 'Jack · Tab 2', true)
  await search(page, 'Open linked tab')
  await drive(page, 8)
  await button(page, 'Close Jack').click()
  await expect(page.locator('dialog[open]')).toContainText('Saved links keep the source')
  await button(page, 'Close project').click()
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText(project.name)
  expect((await current(page)).components![0].instances![1].travel).toBe(8)
  await expect(page.getByRole('tab', { name: 'Jack', exact: true })).toHaveCount(0)
  await button(page, 'Jack <2>').click()
  await search(page, 'Reopen linked tab')
  await drive(page, 4)
  await tab(page, project.name)
  const doc = await current(page)
  expect(doc.components![0].instances![1].travel).toBe(4)
  expect(doc.instances).toEqual(project.instances)
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const raw = await readFile(await download.path(), 'utf8')
  expect(raw).not.toContain('"openTabs"')
  expect(readProject(raw).components![0].instances![1].travel).toBe(4)
})
test('a changed saved source pauses propagation until the parent explicitly accepts it', async ({ page }) => {
  await linkedFixture(page, true)
  await page.evaluate(() => {
    const key = 'bloodform:document:1'
    const root = JSON.parse(localStorage.getItem(key)!)
    root.openTabs.others[0].doc.instances[1].travel = 7
    localStorage.setItem(key, JSON.stringify(root))
  })
  await page.reload()
  await expect(page.locator('#toast')).toContainText('Updates paused')
  expect((await current(page)).components![0].instances![1].travel).toBe(2)
  await tab(page, 'Jack')
  await drive(page, 8)
  await tab(page, 'Fixture')
  expect((await current(page)).components![0].instances![1].travel).toBe(2)
  await button(page, 'Jack <1>').click()
  await search(page, 'Refresh linked component')
  expect((await current(page)).components![0].instances![1].travel).toBe(8)
  await page.reload()
  await tab(page, 'Jack')
  await drive(page, 5)
  await tab(page, 'Fixture')
  expect((await current(page)).components![0].instances![1].travel).toBe(5)
})
test('a missing saved source never binds to a same-name project until explicitly relinked', async ({
  page,
}) => {
  await linkedFixture(page, true)
  await page.evaluate(() => {
    const key = 'bloodform:document:1'
    const root = JSON.parse(localStorage.getItem(key)!)
    delete root.openTabs.others[0].id
    localStorage.setItem(key, JSON.stringify(root))
  })
  await page.reload()
  await expect(page.locator('#toast')).toContainText('Saved source missing')
  await tab(page, 'Jack')
  await drive(page, 5)
  await tab(page, 'Fixture')
  expect((await current(page)).components![0].instances![1].travel).toBe(2)
  await button(page, 'Jack <1>').click()
  await search(page, 'Relink component')
  await expect(page.getByLabel('Link duration')).toHaveValue('saved')
  await expect(page.locator('dialog[open]')).toContainText('Saved source missing')
  await button(page, 'Relink all').click()
  expect((await current(page)).components![0].instances![1].travel).toBe(5)
  await search(page, 'Unlink component')
  await page.reload()
  await tab(page, 'Jack')
  await drive(page, 7)
  await tab(page, 'Fixture')
  expect((await current(page)).components![0].instances![1].travel).toBe(5)
})
