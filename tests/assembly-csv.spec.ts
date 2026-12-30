import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { empty, feature } from '../src/project.ts'
import { openProject } from './open-project.ts'

async function report(page: Page, command: string, suffix: string) {
  await page.locator('#find').click()
  await page.getByLabel('Search tools').fill(command)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: command, exact: true }).click()
  const file = await download
  expect(file.suggestedFilename().endsWith(suffix)).toBe(true)
  return readFile(await file.path(), 'utf8')
}

test('assembly search CSVs report active quantity and world placements and escape the project name', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/BloodForm.html')).href)
  await expect(page.locator('#doc-name')).toHaveText('Untitled part')
  await openProject(page, {
    ...empty(),
    name: '=1+1,"Set"',
    start_in_assembly: true,
    features: [feature({ width: 8, length: 4, depth: 2 })],
    instances: [
      { x: 100, y: 20, z: 5, angle: 90, fixed: true, suppressed: true },
      { x: 10, y: 5, z: 2, angle: 15, parent: 1, mate: 1, spin: 30 },
      { x: 0, y: 0, z: 0, angle: 0, parent: 2, mate: 9, mirror_axis: 1, mirror_offset: 4, mirror_heading: 1 },
      { x: 45, y: 0, z: 0, angle: 0, parent: 1, mate: 7, driver: 2, ratio: -2 },
    ],
  })
  const document = () => page.evaluate(() => localStorage.getItem('bloodform:document:1'))
  const before = await document()
  const bom = await report(page, 'Export BOM CSV', '-BOM.csv')
  expect(bom).toBe('Item,Part,Material,Quantity\r\n1,Part 1,Aluminum,3\r\n')
  const csv = await report(page, 'Export instance placements CSV', '-placements.csv')
  const lines = csv.split('\r\n')
  expect(lines).toHaveLength(6)
  expect(lines[0]).toBe(
    'Assembly,Instance,Name,Material,Status,Placement,Source,Driver,X mm,Y mm,Z mm,Rotation Z deg',
  )
  expect(lines[5]).toBe('')
  const prefix = '"\'=1+1,""Set"""'
  for (const row of lines.slice(1, 5)) expect(row.startsWith(prefix + ',')).toBe(true)
  expect(lines[1]).toContain(',1,Part 1 <1>,Aluminum,Suppressed,Fixed,,,')
  expect(lines[2]).toContain(',2,Part 1 <2>,Aluminum,Active,Revolute,1,,')
  expect(lines[3]).toContain(',3,Part 1 <3>,Aluminum,Active,Mirror,2,,')
  expect(lines[4]).toContain(',4,Part 1 <4>,Aluminum,Active,Gear,1,2,')
  const position = (line: string) => line.split(',').slice(-4).map(Number)
  expect(position(lines[2])).toEqual([95, 30, 7, 135])
  expect(position(lines[3])).toEqual([95, 18, 7, 225])
  expect(position(lines[4])).toEqual([100, 65, 5, 30])
  expect(await document()).toBe(before)
})
