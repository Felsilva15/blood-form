import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ width: 40, length: 24, depth: 12 })
const a = feature({ datum: 3, x: -10, y: -4, z: 2 })
const b = feature({ datum: 3, x: 11, y: 5, z: 9 })
const fs = [block, a, b]
const ann = { axis: 0, from: 2, to: 3, upper: 0.03, lower: 0.01 }
const sheet = {
  name: 'Station',
  paper: 'A4',
  revision: 'B',
  scale: 0.5,
  dimensions: true,
  hidden: true,
  annotation: ann,
  assembly: false,
}
const doc = () => readProject(JSON.stringify({ ...empty(), features: fs, drawing_sheets: [sheet] }))
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const draw = (annotation = ann, rows = fs, scale = 0.5) =>
  text(cad.drawingDxf(rows, scale, true, true, undefined, undefined, undefined, sheet, annotation))
const tag = (rec: string, key: number) => Number(rec.split('\n' + key + '\n')[1].split('\n')[0])
function inspect(file: string) {
  const seg = file.split('\n0\nDIMENSION\n')
  assert.equal(seg.length, 2)
  const d = '\n' + seg[1]
  const style = '\n' + file.split('\n0\nDIMSTYLE\n')[1].split('\n0\nENDTAB')[0]
  return { points: [13, 23, 14, 24].map((k) => tag(d, k)), angle: tag(d, 50), style }
}
test('linked linear dimensions project the correct endpoints, true units and tolerance at each scale', () => {
  const expected = [
    [5, 30, 15.5, 34.5],
    [44, 1, 48.5, 4.5],
    [5, 1, 15.5, 4.5],
  ]
  for (const [axis, value] of [21, 9, 7].entries()) {
    const file = draw({ ...ann, axis })
    const { points, angle, style } = inspect(file)
    assert.deepEqual(points, expected[axis])
    assert.equal(angle, axis === 2 ? 90 : 0)
    assert.equal(tag(style, 144), 2)
    assert.equal(tag(style, 71), 1)
    assert.equal(tag(style, 47), 0.03)
    assert.equal(tag(style, 48), 0.01)
    assert(file.includes('\n1\n' + value + ' +0.03/-0.01\n'))
    assert.deepEqual(inspect(draw({ ...ann, axis, from: 3, to: 2 })).points, expected[axis])
  }
  const changed = draw({ ...ann, upper: 0.01 }, [block, a, { ...b, parameters: 'x = 7' }], 1)
  assert(changed.includes('\n1\n17 %%p0.01\n'))
  assert.deepEqual(inspect(changed).points, [10, 40, 27, 49])
})
test('extents measure just the chosen axis, alone or with one point, section and assembly', () => {
  const plain = { axis: 0, from: 0, to: 0, upper: 0, lower: 0 }
  assert.deepEqual(inspect(draw(plain)).points, [0, 38, 20, 38])
  assert.deepEqual(inspect(draw({ ...plain, to: 3 })).points, [0, 38, 15.5, 34.5])
  assert.deepEqual(inspect(draw({ ...plain, from: 2 })).points, [5, 30, 20, 38])
  const file = text(
    cad.drawingDxf(fs, 1, false, true, undefined, undefined, { axis: 2, percent: 50 }, sheet, ann),
  )
  assert.match(file, /SECTION_HATCH/)
  assert.deepEqual(inspect(file).points, [10, 40, 31, 49])
  const pos = { x: 0, y: 0, z: 0, angle: 0 }
  const assembly = text(
    cad.drawingDxf([block], 0.5, false, true, [pos, { ...pos, x: 58 }], undefined, undefined, sheet, plain),
  )
  assert.deepEqual(inspect(assembly).points, [0, 38, 49, 38])
  assert(assembly.includes('\n1\n98\n'))
  assert.throws(() => cad.drawingDxf(fs, 0.5, false, true, [pos], undefined, undefined, sheet, ann))
})
test('annotation links remap on history edits and never silently rebind to another reference', () => {
  const d = doc()
  assert.deepEqual(d.drawing_sheets, [sheet])
  assert.throws(() => removeFeature(d, 1), /drawing/i)
  swapFeatures(d.features, 1, 2, d.configurations, d.drawing_sheets)
  assert.deepEqual(d.drawing_sheets?.[0].annotation, { ...ann, from: 3, to: 2 })
  removeFeature(d, 0)
  assert.deepEqual(d.drawing_sheets?.[0].annotation, { ...ann, from: 2, to: 1 })
  for (const bad of [
    { annotation: { ...ann, from: 4 } },
    { annotation: { ...ann, axis: 4 } },
    { annotation: { ...ann, to: 2 } },
    { annotation: { ...ann, lower: '3' } },
    { dimensions: false },
    { assembly: true },
  ]) {
    assert.throws(() =>
      readProject(JSON.stringify({ ...empty(), features: fs, drawing_sheets: [{ ...sheet, ...bad }] })),
    )
  }
})
test('unavailable points, zero spans and invalid limits fail instead of dropping annotations', () => {
  for (const bad of [
    { from: 1 },
    { from: 3 },
    { to: 4 },
    { axis: 3 },
    { lower: 22 },
    { upper: -0.01 },
    { lower: NaN },
    { upper: 0.000000001 },
  ]) {
    assert.throws(() => draw({ ...ann, ...bad }))
  }
  for (const changed of [{ x: 11 }, { hidden: true }, { x: -21 }, { y: 15 }])
    assert.throws(() => draw(ann, [block, { ...a, ...changed }, b]))
  assert.throws(() => cad.drawingDxf(fs, 1, true, false, undefined, undefined, undefined, sheet, ann))
  assert.equal(inspect(draw()).points[0], 5)
})
