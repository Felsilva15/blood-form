import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ width: 60, length: 45, depth: 16 })
const sheet = {
  name: 'Slide guide',
  revision: 'B2',
  paper: 'A4',
  assembly: false,
  dimensions: true,
  hidden: true,
  scale: 1,
}
function draw(width = 60, scale = 1, paper = 'A4', name = sheet.name, dimensions = true) {
  return new TextDecoder().decode(
    engine.drawingDxf([{ ...plate, width }], scale, true, dimensions, undefined, undefined, undefined, {
      name,
      paper,
      revision: 'B2',
    }),
  )
}
function extent(dxf: string, which: string) {
  const match = dxf.split('$EXT' + which + '\n10\n')[1].split('\n')
  return [Number(match[0]), Number(match[2])]
}

test('landscape frames keep view coordinates and fit actual dimension bounds at the selected scale', () => {
  for (const [paper, w, h] of [
    ['A4', 297, 210],
    ['A3', 420, 297],
    ['Letter', 279.4, 215.9],
  ] as const) {
    for (const dims of [true, false]) {
      const file = draw(60, 1, paper, 'Guide', dims)
      const a = extent(file, 'MIN'),
        b = extent(file, 'MAX')
      assert(Math.abs(b[0] - a[0] - w) < 1e-7)
      assert(Math.abs(b[1] - a[1] - h) < 1e-7)
      assert(a[0] < (dims ? -17 : 0) && a[1] + 30 < (dims ? -17 : 0))
      assert(b[0] > 60 + 20 + 45 && b[1] > 16 + 20 + 45 + (dims ? 17 : 0))
      assert.match(file, /\n8\nFRAME\n/)
      assert.match(file, /\n1\nGuide\n/)
      assert.match(file, /\n1\nREV B2\n/)
      assert.equal(file.includes('\nDIMENSION\n'), dims)
    }
  }
  assert.throws(() => draw(300), /fit/)
  assert.match(draw(300, 0.5), /\n1\nSCALE 0.5/)
  assert.throws(() => draw(50, 1, 'A7'))
  for (const bad of ['', '   ', '\n0\nENDSEC', '%%d', 'A\\U+000A', 'a'.repeat(41)])
    assert.throws(() => draw(60, 1, 'A4', bad))
  const raw = engine.drawingDxf([plate])
  assert(!new TextDecoder().decode(raw).includes('\nFRAME\n'))
})
test('named drawing specs survive storage with no cached geometry and reject ambiguous names or invalid inputs', () => {
  const project = { ...empty(), features: [plate] }
  const read = (...sheets: object[]) =>
    readProject(JSON.stringify({ ...project, drawing_sheets: sheets })).drawing_sheets
  assert.deepEqual(read(sheet), [sheet])
  const cut = { ...sheet, assembly: true, section: { axis: 2, percent: 50 } }
  assert.deepEqual(read(cut), [cut])
  assert.deepEqual(read(sheet, { ...sheet, assembly: true }), [sheet, { ...sheet, assembly: true }])
  assert.throws(() => read(sheet, { ...sheet, name: 'slide guide' }))
  assert.throws(() => read(...Array.from({ length: 33 }, (_, i) => ({ ...sheet, name: 'View ' + i }))))
  for (const bad of [
    { assembly: 'yes' },
    { paper: 'A7' },
    { scale: 0 },
    { dimensions: 1 },
    { hidden: {} },
    { name: 'Foo\nBar' },
    { revision: '%x' },
    { section: { axis: 1, percent: 100 } },
    { section: { axis: 3, percent: 50 }, assembly: true },
  ])
    assert.throws(() => read({ ...sheet, ...bad }))
})

test('wide sheet names stay within the narrowest paper cell and HANDSEED clears all frame handles', () => {
  const file = draw(44, 1, 'Letter', '@'.repeat(40))
  const seed = parseInt(file.split('$HANDSEED\n5\n')[1], 16)
  const handles = [...file.matchAll(/\n5\n([0-9A-F]+)\n330\n41\n100\nAcDbEntity\n8\nFRAME\n/g)]
  assert.equal(handles.length, 13)
  assert(handles.every((m) => parseInt(m[1], 16) < seed))
  const title = file.split('0\nTEXT\n').find((ent) => ent.includes('@'.repeat(40)))!
  const factor = Number(title.split('\n41\n').at(-1)!.split('\n')[0])
  assert(factor > 0 && factor * 40 * 4 <= 279.4 - 20 - 124 - 6 + 1e-7)
})
