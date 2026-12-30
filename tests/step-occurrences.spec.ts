import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { startEngine } from '../src/engine.ts'
import { readProject, feature, type Project } from '../src/project.ts'
import { referenceStep } from './step-occurrence-fixture.ts'

test('a product STEP installation opens offline, shares edits and retains independent placements on reopen', async ({
  page,
}) => {
  const cad = await startEngine(await readFile(resolve('src/bloodform.wasm')))
  const file = referenceStep(
    new TextDecoder().decode(cad.step(cad.build([feature({ x: 4, y: 2, width: 8, length: 4, depth: 6 })])!)),
  )
    .replace("PRODUCT('BloodForm','BloodForm'", "PRODUCT('P01','Saddle'")
    .replace("PRODUCT('fixture','fixture'", "PRODUCT('A01','Bearing mount'")
    .replace("#7804=CARTESIAN_POINT('',(0.,0.,0.))", "#7804=CARTESIAN_POINT('',(1.,2.,3.))")
    .replace('#7804,#7803,#7801', '#7804,#7803,#7802')
  const pick = (text: string, name = 'Occurrence.step') =>
    page.locator('#open').setInputFiles({
      name,
      mimeType: name.endsWith('.step') ? 'model/step' : 'application/json',
      buffer: Buffer.from(text),
    })
  const current = (): Promise<Project> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bloodform:document:1')!))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const search = async (name: string) => {
    await page.locator('#find').click()
    await page.getByLabel('Search tools').fill(name)
    await button(name).click()
  }
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await pick(file)
  const rows = page.locator('#tree .row')
  const labels = ['Saddle <1>', 'Saddle <2>']
  await expect(rows).toHaveText(labels)
  const before = await current()
  expect(before.components).toHaveLength(1)
  expect(before.instances[0].angle).toBeCloseTo(0)
  const points = before.instances.map((row) => [row.x, row.y, row.z])
  for (const [i, expected] of [[23, 5, 0], [0, 35, -3]].entries()) {
    expected.forEach((value, axis) => expect(points[i][axis]).toBeCloseTo(value, 7))
  }
  await button('Bill of materials').click()
  await expect(page.locator('#inspect')).toContainText('Saddle2MaterialAluminum')
  await button(labels[0]).click()
  await search('Open component in Part Studio')
  await expect(page.locator('#doc-name')).toHaveText('Saddle')
  await rows.last().dblclick()
  await page.getByRole('spinbutton', { name: 'Depth', exact: true }).fill('12')
  await button('Accept').click()
  await page.getByRole('tab', { name: 'Bearing mount', exact: true }).click()
  await button(labels[1]).click()
  await search('Update component from tab')
  await page.getByRole('combobox', { name: 'Source part' }).selectOption({ label: 'Saddle · Tab 2' })
  await button('Update all').click()
  const after = await current()
  expect(after.components![0].features.at(-1)!.depth).toBe(12)
  expect(after.instances).toEqual(before.instances)
  expect(cad.build(after.features, after.instances, after.components)!.volume).toBeCloseTo(768)
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const text = await readFile(await download.path(), 'utf8')
  expect(readProject(text).components).toHaveLength(1)
  await pick(file.replace('#8103,#8101', '#8108,#8101'))
  await expect(page.locator('#toast')).toContainText('STEP')
  expect(await current()).toEqual(after)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await pick(text, 'Fixture.bloodform')
  await expect(rows).toHaveText(labels)
  expect((await current()).instances).toEqual(before.instances)
})
