import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const sketch = feature({ name: 'Outline', sketch: true, width: 40, length: 24 })
const sheet = feature({ name: 'Planar surface', datum: 21, reference: 1, z: 5, offset_x: 2 })
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)
const step = (rows: (typeof sheet)[], index: number) =>
  new TextDecoder().decode(engine.sheetStep(rows, index))

test('a bounded plane is a single open STEP face and adds no solid', () => {
  const rows = [sketch, sheet]
  assert.equal(engine.build(rows), null)
  near(engine.frames.get(1)!.origin[2], 5)
  const [plane] = engine.planarSheets(rows)
  assert.equal(plane.index, 1)
  near(plane.area, 44 * 28)
  assert.deepEqual(plane.vertices, [22, 14, 5, -22, 14, 5, -22, -14, 5, 22, -14, 5])
  const file = step(rows, 1)
  for (const entity of [
    'PLANE',
    'ADVANCED_FACE',
    'OPEN_SHELL',
    'SHELL_BASED_SURFACE_MODEL',
    'FACE_OUTER_BOUND',
  ])
    assert.equal(file.split('=' + entity + '(').length, 2)
  assert.doesNotMatch(file, /CLOSED_SHELL|MANIFOLD_SOLID_BREP|NaN|Infinity/)
  assert.equal(file.match(/=EDGE_CURVE\(/g)?.length, 4)
  assert.equal(file.match(/=VERTEX_POINT\(/g)?.length, 4)
  assert.equal(file.match(/=ORIENTED_EDGE\(/g)?.length, 4)
  assert.throws(() => step(rows, 0))
})

test('linked normal offsets and in-plane extensions replay from the edited sketch', () => {
  const offset = { ...sheet, name: 'Offset surface', reference: 2, z: -7, offset_x: 0 }
  const extend = { ...sheet, name: 'Extend surface', reference: 3, z: 0, offset_x: -3 }
  const project = readProject(JSON.stringify({ ...empty(), features: [sketch, sheet, offset, extend] }))
  assert.throws(() => removeFeature(project, 1))
  const rows = project.features
  rows[0].width = 50
  const planes = engine.planarSheets(rows)
  assert.equal(planes.length, 3)
  near(planes[1].area, 54 * 28)
  near(planes[2].area, 48 * 22)
  near(planes[2].vertices[2], -2)
  rows[1].hidden = true
  assert.deepEqual(engine.planarSheets(rows), [])
  assert.throws(() => step(rows, 3))
})

test('face-supported sheets track the sketch frame without altering the solid', () => {
  const block = feature({ width: 40, length: 24, depth: 8 })
  const side = { ...sketch, reference: 1, face: 11, width: 12, length: 4 }
  const rows = [block, side, { ...sheet, reference: 2 }]
  const part = engine.build(rows)!
  near(part.volume, 40 * 24 * 8)
  assert.equal(part.topology.patches, 6)
  const [plane] = engine.planarSheets(rows)
  near(plane.area, 16 * 8)
  for (let i = 1; i < plane.vertices.length; i += 3) near(plane.vertices[i], 17)
  rows[0].length = 28
  near(engine.planarSheets(rows)[0].vertices[1], 19)
})

test('outlines follow concave miters and circles keep their analytic STEP trim', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 6 },
    { x: 10, y: 6 },
    { x: 10, y: 24 },
    { x: 0, y: 24 },
  ]
  const rows = [{ ...sketch, shape: 4, path }, sheet]
  near(engine.planarSheets(rows)[0].area, 44 * 28 - 30 * 18)
  assert.equal(step(rows, 1).match(/=EDGE_CURVE\(/g)?.length, 6)
  assert.throws(() => engine.build([rows[0], { ...sheet, offset_x: -3 }]))
  const round = [{ ...sketch, shape: 1, x: 12, y: -3 }, sheet]
  near(engine.planarSheets(round)[0].area, Math.PI * 22 ** 2)
  const file = step(round, 1)
  assert.match(file, /=CIRCLE\(/)
  assert.equal(file.match(/=EDGE_CURVE\(/g)?.length, 2)
  assert.equal(file.match(/=VERTEX_POINT\(/g)?.length, 2)
  assert.equal(file.match(/=ADVANCED_FACE\(/g)?.length, 1)
})

test('collapsed outlines, patterned or missing sources and mixed features fail early', () => {
  for (const source of [
    { ...sketch, nx: 2 },
    { ...sketch, sketch: false },
  ])
    assert.throws(() => engine.build([source, sheet]))
  for (const invalid of [
    { reference: 0 },
    { reference: 2 },
    { reference_b: 1 },
    { shape: 2 },
    { profile: 1 },
    { cut: true },
    { support: 2 },
    { reverse: true },
    { offset_x: -12 },
    { offset_x: 10001 },
  ])
    assert.throws(() => engine.build([sketch, { ...sheet, ...invalid }]))
})

test('exact trims have a single ordered outer loop, shared endpoints and no collapsed edges', () => {
  for (const [profile, extension, expected, curve, count] of [
    [{ radius: 4 }, 2, 44 * 28 - (4 - Math.PI) * 36, 'CIRCLE', 8],
    [{ shape: 2 }, -2, 16 * 20 + Math.PI * 100, 'CIRCLE', 6],
    [{ shape: 5, width: 16 }, 0, Math.PI * 96, 'ELLIPSE', 2],
    [{ shape: 3, sides: 4 }, 2, (20 * Math.sqrt(2) + 4) ** 2, 'LINE', 4],
  ] as const) {
    const rows = [
      { ...sketch, ...profile, angle: 20, support: 1, z: 3 },
      { ...sheet, offset_x: extension },
    ]
    const [surface] = engine.planarSheets(rows)
    near(surface.area, expected)
    for (let i = 1; i < surface.vertices.length; i += 3) near(surface.vertices[i], -8)
    const file = step(rows, 1)
    assert(file.includes('=' + curve + '('))
    const edges = [...file.matchAll(/#(\d+)=EDGE_CURVE\('',#(\d+),#(\d+),#\d+,.T.\)/g)]
    assert.equal(edges.length, count)
    assert.equal(file.match(/=VERTEX_POINT\(/g)?.length, count)
    assert.equal(file.match(/=EDGE_LOOP\(/g)?.length, 1)
    assert.equal(new Set(edges.map((e) => e[2])).size, count)
    for (const [i, edge] of edges.entries()) {
      assert.notEqual(edge[2], edge[3])
      assert.equal(edge[3], edges[(i + 1) % count][2])
    }
  }
  assert.throws(() => engine.build([{ ...sketch, shape: 5 }, sheet]))
  assert.throws(() =>
    engine.build([
      { ...sketch, radius: 2 },
      { ...sheet, offset_x: -2 },
    ]),
  )
})

test('parameter edits on the source sketch propagate through the surface and its downstream sketch', () => {
  const source = { ...sketch, parameters: 'let span = 16\nwidth = span\nlength = span / 2' }
  const rows = [source, sheet, { ...sketch, reference: 2 }, feature({ profile: 3, depth: 4 })]
  near(engine.planarSheets(rows)[0].area, 20 * 12)
  const part = engine.build(rows)!
  near(part.volume, 40 * 24 * 4)
  near(part.frames.get(2)!.origin[2], 5)
  source.parameters = 'width = 20\nlength = 7'
  near(engine.planarSheets(rows)[0].area, 24 * 11)
})
