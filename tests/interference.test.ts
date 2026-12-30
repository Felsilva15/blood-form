import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const bar = [feature({ width: 10, length: 4, depth: 2 })]
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)

test('interference preserves row IDs, resolves parents and reports each active pair once', () => {
  const poses = [
    { ...origin, x: 8, angle: 90, suppressed: true },
    { ...origin, parent: 1 },
    { ...origin, parent: 1, x: 8, z: 1 },
    { ...origin, parent: 2 },
  ]
  const before = cad.build(bar, poses)!
  const clashes = cad.interference(bar, poses)
  assert.deepEqual(
    clashes.map((p) => [p.first, p.second]),
    [
      [1, 2],
      [1, 3],
      [2, 3],
    ],
  )
  clashes.forEach((p, i) => near(p.volume, [8, 80, 8][i]))
  // Inspection must not merge bodies or replace the active part or its frames.
  assert.equal(cad.frames, before.frames)
  near(before.volume, 240)
  assert.deepEqual(cad.interference(bar, []), [])
  assert.deepEqual(cad.interference(bar, [origin]), [])
  assert.equal(cad.interference(bar, Array(32).fill(origin)).length, 496)
})

test('face, edge and vertex contact do not count, even with overlapping rotated bounds', () => {
  for (const q of [{ x: 10 }, { x: 10, y: 4 }, { x: 10, y: 4, z: 2 }, { z: 2 }, { y: 4.01 }])
    assert.deepEqual(cad.interference(bar, [origin, { ...origin, ...q }]), [])
  const diagonal = { ...origin, angle: 45 }
  for (const offset of [4, 4.1]) {
    const shift = offset / Math.SQRT2
    assert.deepEqual(cad.interference(bar, [diagonal, { ...diagonal, x: -shift, y: shift }]), [])
  }
  near(cad.interference(bar, [origin, { ...origin, angle: 90 }])[0].volume, 32)
  near(cad.interference(bar, [origin, { ...origin, x: 9.9999 }])[0].volume, 0.0008)
})

test('the Boolean respects material removed by a through pocket', () => {
  const frame = [
    feature({ width: 8, length: 8, depth: 2 }),
    feature({ width: 4, length: 4, cut: true, through: true }),
  ]
  // 7 by 8 of common stock, minus the union of the two shifted pockets.
  near(cad.interference(frame, [origin, { ...origin, x: 1 }])[0].volume, 72)
})

test('cylinders, tubes and balls use curved boundaries even below display chord tolerance', () => {
  const shaft = [feature({ shape: 1, width: 10, depth: 6 })]
  const tube = [feature({ shape: 8, width: 10, length: 6, depth: 6 })]
  const ball = [feature({ shape: 7, width: 10 })]
  const second = { ...origin, x: 3, y: 4, z: 2 }
  near(
    cad.interference(shaft, [origin, second])[0].volume,
    4 * ((50 * Math.PI) / 3 - (25 * Math.sqrt(3)) / 2),
  )
  near(cad.interference(tube, [origin, { ...origin, z: 1 }])[0].volume, 80 * Math.PI)
  near(cad.interference(ball, [origin, { ...origin, x: 6 }])[0].volume, (104 * Math.PI) / 3)
  for (const solid of [shaft, tube, ball]) {
    assert.deepEqual(cad.interference(solid, [origin, { ...origin, x: 6, y: 8 }]), [])
    assert(cad.interference(solid, [origin, { ...origin, x: 6, y: 7.9999 }])[0].volume > 0)
  }
})

test('invalid input fails without publishing a partial interference report', () => {
  assert.throws(() => cad.interference(bar, [{ ...origin, parent: 1 }]), /earlier instance/)
  assert.throws(() => cad.interference(bar, Array(33).fill(origin)), /Limit/)
  assert.throws(() => cad.interference([feature({ width: 0 })], [origin, origin]), /Dimensions/)
  assert.throws(() => cad.interference([], [origin, origin]), /solid/)
  assert.throws(() => cad.interference(bar, [{ ...origin, x: 10001 }]), /10,000/)
})

test('independent histories can be fully contained in material, in a void, or cross a void wall', () => {
  const block = [feature({ width: 12, length: 12, depth: 12 })]
  const cavity = [...block, feature({ width: 8, length: 8, depth: 8, z: 10, cut: true })]
  const probe = [feature({ width: 2, length: 2, depth: 2, z: 5 })]
  near(cad.interferenceVolume(block, probe), 8)
  near(cad.interferenceVolume(probe, block), 8)
  assert.equal(cad.interferenceVolume(cavity, probe), 0)
  assert.equal(cad.interferenceVolume(cavity, [{ ...probe[0], x: 3 }]), 0)
  near(cad.interferenceVolume(cavity, [{ ...probe[0], x: 4 }]), 4)
  const outer = feature({ shape: 7, width: 12 })
  const inner = feature({ shape: 7, width: 2, z: 5 })
  near(cad.interferenceVolume([outer], [inner]), (4 * Math.PI) / 3)
  assert.throws(() => cad.interferenceVolume([], probe), /solid/)
})

test('an empty assembly returns an empty report before any stock exists', () => {
  assert.deepEqual(cad.interference([], []), [])
})

test('coincident drilled plates use the full analytic material volume', () => {
  const stock = feature({ width: 60, length: 36, depth: 8 })
  const bore = feature({ shape: 1, width: 6, cut: true, through: true, reference: 1, x: 5, y: 2 })
  const poses = [origin, { ...origin, angle: 360 }]
  near(cad.interference([stock, bore], poses)[0].volume, 8 * (2160 - Math.PI * 9))
})

test('opposed axes, stepped shoulders and sealed cylindrical voids preserve radial material', () => {
  const drum = feature({ shape: 1, width: 10, depth: 10 })
  const turn = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 180, z: 12 })
  const shaft = feature({ shape: 1, width: 4, depth: 5 })
  const throat = feature({ shape: 1, width: 4, depth: 5, z: 10 })
  near(cad.interferenceVolume([drum], [shaft, turn]), 12 * Math.PI)
  near(cad.interferenceVolume([drum, throat], [{ ...drum, z: 8 }]), 70 * Math.PI)
  const hollow = feature({ shell_kind: 4, thickness: 1 })
  near(cad.interferenceVolume([drum, hollow], [shaft]), 4 * Math.PI)
  assert.equal(cad.interferenceVolume([drum, hollow], [{ ...shaft, z: 2 }]), 0)
  const ball = feature({ shape: 7, width: 10 })
  assert.equal(cad.interferenceVolume([ball, hollow], [{ ...ball, width: 4, z: 3 }]), 0)
})

test('a cylindrical mate changes interference through both spin and travel', () => {
  const motion = { ...origin, parent: 1, mate: 3, spin: 90, travel: 1 }
  near(cad.interference(bar, [origin, motion])[0].volume, 16)
  assert.deepEqual(cad.interference(bar, [origin, { ...motion, travel: 2 }]), [])
})
