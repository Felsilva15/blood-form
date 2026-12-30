import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = { x: 0, y: 0, z: 0, angle: 0 }
const block = [feature({ width: 10, length: 6, depth: 2 })]
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('minimum distance gives world-space witnesses on opposing vertices, caps and walls', () => {
  const poses = [p, { ...p, x: 13, y: 10, z: 14 }]
  const gap = engine.clearance(block, poses, 0, 1)
  near(gap.distance, 13)
  assert.deepEqual(gap.first, { x: 5, y: 3, z: 2 })
  assert.deepEqual(gap.second, { x: 8, y: 7, z: 14 })
  const back = engine.clearance(block, poses, 1, 0)
  assert.deepEqual(back.first, gap.second)
  assert.deepEqual(back.second, gap.first)
  near(engine.clearance(block, [p, { ...p, x: 12, y: 1, z: 1 }], 0, 1).distance, 2)
  const spin = engine.clearance(block, [p, { ...p, x: 10, angle: 90 }], 0, 1)
  near(spin.distance, 2)
})

test('crossing solids, touching faces, and contained detached lumps have zero gap', () => {
  for (const q of [p, { ...p, angle: 90 }, { ...p, x: 10 }, { ...p, x: 10, z: 2, y: 6 }]) {
    const result = engine.clearance(block, [p, q], 0, 1)
    assert.equal(result.distance, 0)
    assert.deepEqual(result.first, result.second)
  }
  const stud = feature({ width: 2, length: 2, depth: 1, z: 0.5, x: 20 })
  const part = [...block, stud]
  const result = engine.clearance(part, [p, { ...p, x: 20 }], 0, 1)
  assert.equal(result.distance, 0)
  near(engine.clearance(part, [p, { ...p, x: 28 }], 0, 1).distance, 2)
})

test('an oblique shaft resolves radial and axial clearance analytically', () => {
  const shaft = feature({ shape: 1, width: 10, depth: 16 })
  const rotate = feature({ transform: 1, dir_y: 1, dir_z: 0, angle: 30 })
  const gap = engine.clearance([shaft, rotate], [p, { ...p, y: 13 }], 0, 1)
  assert.equal(gap.analytic, true)
  near(gap.distance, 3)
  near(gap.first.y, 5)
  near(gap.second.y, 8)
  const radial = engine.clearance([shaft], [p, { ...p, x: 7.8, y: 10.4, z: 20 }], 0, 1)
  assert.equal(radial.analytic, true)
  near(radial.distance, 5)
  near(radial.first.x, 3)
  near(radial.first.y, 4)
  near(radial.first.z, 16)
  near(radial.second.x, 4.8)
  near(radial.second.y, 6.4)
  near(radial.second.z, 20)
})

test('concentric tubes and hollow balls handle axial clearance and intersecting rims', () => {
  const tube = feature({ shape: 8, width: 10, length: 6, depth: 4 })
  const result = engine.clearance([tube], [p, { ...p, z: 6 }], 0, 1)
  assert(result.analytic)
  near(result.distance, 2)
  assert(Math.hypot(result.first.x, result.first.y) >= 3)
  const crossing = engine.clearance([tube], [p, { ...p, x: 1 }], 0, 1)
  near(crossing.distance, 0)
  for (const x of [0, 1]) assert(Math.hypot(crossing.first.x - x, crossing.first.y) >= 3 - 1e-8)
  const sphere = [feature({ shape: 7, width: 10 }), feature({ shell_kind: 4, thickness: 1 })]
  const gap = engine.clearance(sphere, [p, { ...p, x: 9, y: 12 }], 0, 1)
  assert(gap.analytic)
  near(gap.distance, 5)
  near(gap.first.x, 3)
  near(gap.first.y, 4)
  near(gap.second.x, 6)
  near(gap.second.y, 8)
  const coincident = engine.clearance(sphere, [p, p], 0, 1)
  near(coincident.distance, 0)
  near(Math.hypot(coincident.first.x, coincident.first.y, coincident.first.z - 5), 5)
})

test('motion limits and suppressed parents apply before computing clearance', () => {
  const poses = [
    { ...p, suppressed: true, x: 15, angle: 90 },
    { ...p, parent: 1 },
    { ...p, parent: 1, mate: 5, travel: 13 },
  ]
  const gap = engine.clearance(block, poses, 1, 2)
  near(gap.distance, 3)
  near(gap.first.y, 5)
  near(gap.second.y, 8)
  for (const [i, j] of [
    [0, 1],
    [1, 1],
    [1, 3],
    [-1, 1],
    [1, 1.5],
  ])
    assert.throws(() => engine.clearance(block, poses, i, j), /two/)
  assert.throws(() => engine.clearance([], poses, 1, 2), /solid/)
  assert.throws(() => engine.clearance(block, [p, { ...p, parent: 2 }], 0, 1), /earlier instance/)
})

test('rounded corners offset the closest core witnesses', () => {
  const blank = feature({ width: 10, length: 8, depth: 6 })
  const blend = feature({ dress: 1, reference: 1, edge: 300, radius: 1 })
  const gap = engine.clearance([blank, blend], [p, { ...p, x: 11, y: 10 }], 0, 1)
  assert.equal(gap.analytic, true)
  near(gap.distance, 3)
  near(gap.first.x, 4.6)
  near(gap.first.y, 3.8)
  near(gap.second.x, 6.4)
  near(gap.second.y, 6.2)
})

test('the nearest pair can lie on the interiors of two perpendicular edges', () => {
  const strip = feature({ width: 20, length: 2, depth: 2 })
  const roll = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 45, pivot_z: 1 })
  const gap = engine.clearance([strip, roll], [p, { ...p, angle: 90, z: 5 }], 0, 1)
  near(gap.distance, 5 - 2 * Math.SQRT2)
  near(gap.first.z, 1 + Math.SQRT2)
  near(gap.second.z, 6 - Math.SQRT2)
})
test('parallel tori measure between their center circles and subtract both tube radii', () => {
  const section = feature({ sketch: true, shape: 1, width: 4, x: 8, support: 1 })
  const ring = [section, feature({ form: 1, profile: 1, axis_x: 0 })]
  const lifted = engine.clearance(ring, [p, { ...p, x: 3, z: 7 }], 0, 1)
  assert(lifted.analytic)
  near(lifted.distance, 3)
  near(lifted.first.z, 2)
  near(lifted.second.z, 5)
  const radial = engine.clearance(ring, [p, { ...p, x: 21 }], 0, 1)
  near(radial.distance, 1)
  near(radial.first.x, 10)
  near(radial.second.x, 11)
})
