import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const outline = feature({ name: 'Outline', sketch: true, width: 20, length: 12 })
const sheet = feature({ name: 'Sheet', datum: 21, reference: 1, z: 5, offset_x: 2 })
const make = feature({ name: 'Thicken surface', shell_kind: 15, reference: 2, thickness: 3 })
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)

test('signed thickness creates a linked solid, retains the sheet and restores the project', () => {
  const rows = [outline, sheet, make]
  const part = engine.build(rows)!
  near(part.volume, 24 * 16 * 3)
  near(part.area, 2 * (24 * 16 + 24 * 3 + 16 * 3))
  near(part.frames.get(2)!.origin[2], 8)
  assert.equal(part.topology.patches, 6)
  assert.equal(part.topology.euler, 2)
  assert.equal(part.topology.shells, 1)
  assert.equal(new TextDecoder().decode(engine.step(part)).match(/=CLOSED_SHELL\(/g)?.length, 1)
  assert.match(new TextDecoder().decode(engine.sheetStep(rows, 1)), /=OPEN_SHELL\(/)
  const project = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.throws(() => removeFeature(project, 1))
  project.features[0].width = 32
  project.features[1].offset_x = 1
  project.features[1].z = 7
  project.features[2].thickness = -4
  const reversed = engine.build(project.features)!
  near(reversed.volume, 34 * 14 * 4)
  near(reversed.centroid[2], 5)
  near(reversed.frames.get(2)!.origin[2], 3)
  project.features[1].hidden = true
  assert.equal(engine.build(project.features), null)
  project.features[1].hidden = false
  project.features[2].hidden = true
  assert.equal(engine.build(project.features), null)
})

test('a thickened disk and a concentric cut preserve analytic radii and closed STEP', () => {
  const rows = [
    { ...outline, shape: 1, width: 36 },
    { ...sheet, z: 8 },
    { ...make, thickness: -8 },
    { ...outline, shape: 1, width: 20 },
    { ...sheet, z: 8, offset_x: 0, reference: 4 },
    { ...make, reference: 5, thickness: -8, cut: true },
  ]
  const disk = engine.build(rows.slice(0, 3))!
  near(disk.analytic!.volume, 3200 * Math.PI)
  const ring = engine.build(rows)!
  near(ring.analytic!.volume, 2400 * Math.PI)
  near(ring.analytic!.area, 1080 * Math.PI)
  near(ring.analytic!.centroid[2], 4)
  assert.equal(ring.topology.euler, 0)
  const file = new TextDecoder().decode(engine.step(ring))
  assert.equal(file.match(/=CLOSED_SHELL\(/g)?.length, 1)
  assert.match(file, /=CYLINDRICAL_SURFACE\(/)
  assert.doesNotMatch(file, /OPEN_SHELL|NaN|Infinity/)
  assert(engine.stl(ring).length > 84)
})

test('join, cut and intersect follow the signed sheet normal and retain the supporting face', () => {
  const stock = feature({ width: 40, length: 30, depth: 8 })
  const face = { ...outline, reference: 1, face: 11, length: 4 }
  const panel = { ...sheet, reference: 2, z: 0, offset_x: 0 }
  const rows = [stock, face, panel]
  const linked = { ...make, reference: 3 }
  const joined = engine.build([...rows, linked])!
  near(joined.volume, 9600 + 20 * 4 * 3)
  near(joined.frames.get(3)!.origin[1], 18)
  assert.equal(joined.topology.shells, 1)
  const pocket = engine.build([...rows, { ...linked, thickness: -3, cut: true }])!
  near(pocket.volume, 9600 - 20 * 4 * 3)
  near(pocket.frames.get(3)!.origin[1], 12)
  const clip = engine.build([...rows, { ...linked, thickness: -3, intersect: true }])!
  near(clip.volume, 20 * 4 * 3)
  assert.equal(clip.topology.euler, 2)
  assert.throws(() => engine.build([...rows, { ...linked, cut: true }]))
  assert.throws(() => engine.build([...rows, { ...linked, thickness: -3 }]))
})

test('a rotated asymmetric outline and linked offsets keep the actual mitered footprint', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 6 },
    { x: 10, y: 6 },
    { x: 10, y: 24 },
    { x: 0, y: 24 },
  ]
  const polygon = { ...outline, shape: 4, path, width: 40, length: 24, angle: 30, x: 8, y: 7, support: 2 }
  const rows = [polygon, sheet, { ...sheet, reference: 2, z: -2, offset_x: 1 }, { ...make, reference: 3 }]
  const part = engine.build(rows)!
  near(part.volume, (46 * 30 - 30 * 18) * 3)
  near(part.centroid[0], 4.5)
  assert.equal(part.topology.euler, 2)
  const triangle = [
    { x: 0, y: 0 },
    { x: 3, y: 0 },
    { x: 0, y: 4 },
  ]
  const skew = [
    { ...outline, shape: 4, path: triangle, width: 3, length: 4, angle: 90 },
    { ...sheet, offset_x: 1 },
    make,
  ]
  const result = engine.build(skew)!
  near(result.volume, 24 * 3)
  near(result.centroid[0], 1.0 / 3.0)
  near(result.centroid[1], -0.5)
})

test('non-sheets, missing links, mixed operations, empty Booleans and zero thickness are rejected', () => {
  assert.throws(() => engine.build([outline, { ...make, reference: 1 }]))
  assert.throws(() => engine.build([feature({}), { ...make, reference: 1 }]))
  for (const invalid of [
    { reference: 0 },
    { reference: 3 },
    { reference_b: 1 },
    { shape: 1 },
    { profile: 1 },
    { datum: 1 },
    { reverse: true },
    { offset_x: 1 },
    { open_face: 2 },
    { through: true },
    { cut: true },
    { intersect: true },
    { thickness: 0 },
    { thickness: 0.009 },
    { thickness: -10001 },
    { thickness: 10001 },
    { transform: 1 },
    { nx: 2 },
    { sketch: true },
  ])
    assert.throws(() => engine.build([outline, sheet, { ...make, ...invalid }]))
})

test('a later sketch follows the new cap and an independent chamfer follows the original thickened walls', () => {
  const rows = [outline, sheet, make]
  const upper = { ...outline, reference: 3, face: 1, width: 8, length: 4 }
  const boss = feature({ name: 'Boss', profile: 4, depth: 3 })
  const raised = engine.build([...rows, upper, boss])!
  near(raised.frames.get(3)!.origin[2], 8)
  near(raised.volume, 24 * 16 * 3 + 8 * 4 * 3)
  const changed = engine.build([outline, { ...sheet, z: 7 }, { ...make, thickness: 4 }, upper, boss])!
  near(changed.frames.get(3)!.origin[2], 11)
  near(changed.volume, 24 * 16 * 4 + 8 * 4 * 3)
  const bevel = feature({ name: 'Chamfer', dress: 2, reference: 3, edge: 1, bevel: 1 })
  const finished = engine.build([...rows, bevel])!
  assert(finished.volume < 24 * 16 * 3)
  assert.equal(finished.topology.euler, 2)
  assert.match(new TextDecoder().decode(engine.step(finished)), /=CLOSED_SHELL\(/)
})

test('slots, rounded rectangles, ellipses and regular polygons match their source boundaries', () => {
  for (const source of [
    { ...outline, shape: 2 },
    { ...outline, radius: 2 },
    { ...outline, shape: 5 },
    { ...outline, shape: 3, sides: 7 },
  ]) {
    const rows = [source, { ...sheet, offset_x: source.shape === 5 ? 0 : 1 }, make]
    const [plane] = engine.planarSheets(rows)
    const part = engine.build(rows)!
    assert.equal(part.topology.euler, 2)
    let twice = 0
    for (let i = 0; i < plane.vertices.length; i += 3) {
      const j = (i + 3) % plane.vertices.length
      twice += plane.vertices[i] * plane.vertices[j + 1] - plane.vertices[j] * plane.vertices[i + 1]
    }
    near(part.volume, twice * 1.5)
    assert.equal(new TextDecoder().decode(engine.step(part)).match(/=CLOSED_SHELL\(/g)?.length, 1)
  }
})
