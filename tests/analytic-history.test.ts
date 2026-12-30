import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { feature, type Feature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ width: 20, length: 20, depth: 10 })
const drill = feature({ shape: 1, width: 10, cut: true, through: true })
const cylinder = feature({ shape: 1, width: 20, depth: 10 })
const rounded = [plate, feature({ dress: 1, reference: 1, edge: 300, radius: 2 })]
const datum = feature({ datum: 3, z: 3 })
const outline = feature({ sketch: true, width: 4, length: 4 })
const sheet = feature({ datum: 21, reference: 3, z: 11 })
const tilt = feature({ transform: 1, angle: 20, dir_y: 1, dir_z: 0, x: 4, y: 2, z: 1 })

function signature(part: Part) {
  const file = new TextDecoder().decode(engine.step(part))
  return {
    exact: part.analytic,
    faces: file.match(/=ADVANCED_FACE\(/g)?.length,
    cylinders: file.match(/=CYLINDRICAL_SURFACE\(/g)?.length,
    spheres: file.match(/=SPHERICAL_SURFACE\(/g)?.length,
  }
}

function sameBody(expected: Part, rows: Feature[]) {
  assert(expected.analytic)
  const actual = engine.build(rows)!
  assert.deepEqual(actual.box, expected.box)
  assert.equal(actual.volume, expected.volume)
  assert.deepEqual(signature(actual), signature(expected))
}

test('construction, sketch and sheet rows preserve a drilled solid and its original plane indices', () => {
  const base = engine.build([plate, drill])!
  sameBody(base, [plate, drill, datum])
  sameBody(base, [plate, drill, outline, sheet])
  const attached = { ...drill, through: false, depth: 10, reference: 1 }
  sameBody(engine.build([plate, attached])!, [datum, plate, { ...attached, reference: 2 }])
  sameBody(engine.build([plate, drill, tilt])!, [datum, plate, drill, outline, tilt])
})

test('a linked planar sheet does not facet intersecting cylinders or spheres', () => {
  for (const shape of [1, 7]) {
    const first = { ...cylinder, shape }
    const second = { ...first, x: 12 }
    const body = engine.build([first, second])!
    sameBody(body, [first, second, outline, sheet])
    sameBody(body, [first, datum, second])
  }
})

test('inactive linked edits leave the preceding rounded block, drilled plate and cylinder pair exact', () => {
  for (const rows of [rounded, [plate, drill], [cylinder, { ...cylinder, x: 12 }]]) {
    const expected = engine.build(rows)!
    const off = { ...datum, hidden: true }
    sameBody(expected, [...rows, off, feature({ transform: 1, reference: 3, keep: true, x: 100 })])
    sameBody(expected, [...rows, outline, off, feature({ profile: 3, reference_b: 4 })])
    sameBody(expected, [
      ...rows,
      outline,
      { ...sheet, hidden: true },
      feature({ shell_kind: 15, reference: 4, thickness: 2 }),
    ])
  }
})

test('an active linked operation invalidates stale analytic exports and keeps the new geometry', () => {
  const copy = [...rounded, datum, feature({ transform: 1, reference: 3, keep: true, x: 100 })]
  const moved = engine.build(copy)!
  assert.equal(moved.analytic, null)
  assert.equal(moved.topology.shells, 2)
  assert.equal(moved.box.max[0], 110)
  for (const rows of [
    [plate, drill],
    [cylinder, { ...cylinder, x: 12 }],
  ]) {
    const changed = engine.build([
      ...rows,
      outline,
      sheet,
      feature({ shell_kind: 15, reference: 4, thickness: 2 }),
    ])!
    assert.equal(changed.analytic, null)
    assert.equal(changed.topology.shells, 2)
    assert.equal(changed.box.max[2], 13)
    assert.equal(new TextDecoder().decode(engine.step(changed)).match(/=CLOSED_SHELL\(/g)?.length, 2)
  }
})

test('a suppressed extent leaves the exact outer diameter available to a later bounding box', () => {
  const rows = [
    cylinder,
    { ...drill, width: 4, x: 4 },
    feature({ transform: 1, angle: 1 }),
    outline,
    { ...datum, hidden: true },
    feature({ profile: 4, reference_b: 5 }),
    feature({ shell_kind: 5 }),
  ]
  const bounded = engine.build(rows)!
  assert.deepEqual(bounded.box.min, [-10, -10, 0])
  assert.deepEqual(bounded.box.max, [10, 10, 10])
})
