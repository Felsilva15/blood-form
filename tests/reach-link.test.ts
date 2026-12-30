import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { type Instance } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const zero = { x: 0, y: 0, z: 0 }
const o = { ...zero, angle: 0 }
const base = { ...o, fixed: true }
const drive = { ...o, parent: 1, mate: 1, spin_min: -1080, spin_max: 1080 }
const screw = { ...drive, mate: 4, lead: 6, driver: 2, link_source: 1, link_target: 1, ratio: 1 }

test('Reach point counts full turns through a signed link and respects the downstream stop', () => {
  for (const ratio of [-2, 1, 0.5]) {
    const rows = [base, drive, { ...screw, ratio }]
    const point = { ...zero, x: 10 }
    for (const z of [-6, 6]) {
      const result = cad.reachPoint(rows, 2, point, { ...point, z })
      assert.ok(result.distance < 1e-7)
      assert.equal(result.changes.length, 1)
      const change = result.changes[0]
      assert.equal(change.index, 1)
      assert.equal(change.key, 'spin')
      assert.ok(Math.abs(change.value - (z * 60) / ratio) < 1e-6)
    }
    assert.throws(() => cad.reachPoint(rows, 2, point, { ...point, z: 24 }), /No pose/)
  }
})

test('A tilted screw on a gear and rack moves a rigid member without rewriting passive settings', () => {
  const rows: Instance[] = [
    base,
    drive,
    { ...drive, mate: 7, driver: 2, ratio: -2 },
    { ...o, parent: 1, mate: 8, driver: 3, lead: 36 },
    { ...screw, lead: -6, driver: 4, link_source: 2, spin: 40, ratio: 10, drive_zero: 4, angle_y: 90 },
    { ...o, parent: 5, mate: 15, x: 10 },
  ]
  // -360° at the input gives +720° on the gear and +72 mm on the rack.
  // The screw advances -12 mm along world X, keeping the 10 mm radial offset.
  const before = structuredClone(rows)
  const result = cad.reachPoint(rows, 5, zero, { x: -12, y: 0, z: -10 })
  assert.deepEqual(rows, before)
  assert.equal(result.changes.length, 1)
  assert.equal(result.changes[0].index, 1)
  assert.ok(Math.abs(result.changes[0].value + 360) < 1e-6)
  rows[1].spin = result.changes[0].value
  const pose = cad.placements(rows, true).slice(-6)
  assert.ok(Math.hypot(pose[0] + 12, pose[1], pose[2] + 10) < 1e-7)
})

test('Reach point samples inside a narrow linked range from either stop and fails outside it', () => {
  const slide = { ...o, parent: 1, mate: 2 }
  const link = { ...slide, driver: 2, link_source: 2, link_target: 2, ratio: 10000 }
  for (const ratio of [10000, -10000]) {
    const rows: Instance[] = [base, slide, { ...link, ratio, travel_min: 0, travel_max: 0.05 }]
    for (const z of [0.025, 0.05, 0]) {
      const result = cad.reachPoint(rows, 2, zero, { ...zero, z })
      assert.equal(result.changes.length, 1)
      assert.equal(result.changes[0].index, 1)
      assert.equal(result.changes[0].key, 'travel')
      rows[1] = { ...slide, travel: result.changes[0].value }
      assert.ok(Math.abs(cad.placements(rows)[10] - z) < 1e-7)
    }
    assert.throws(() => cad.reachPoint(rows, 2, zero, { ...zero, z: 0.0501 }), /No pose/)
  }
})
