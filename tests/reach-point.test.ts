import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Instance } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const zero = { x: 0, y: 0, z: 0 }
const base = { ...zero, angle: 0, fixed: true }
const row = { ...zero, angle: 0, parent: 1 }
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
function apply(items: Instance[], index: number, local: typeof zero, target: typeof zero) {
  const backup = structuredClone(items)
  const proposal = cad.reachPoint(items, index, local, target)
  assert.deepEqual(items, backup)
  assert.ok(proposal.distance < 1e-7)
  near(proposal.position.x, target.x)
  near(proposal.position.y, target.y)
  near(proposal.position.z, target.z)
  for (const edit of proposal.changes) {
    assert.equal(backup[edit.index][edit.key] ?? 0, edit.before)
    backup[edit.index][edit.key] = edit.value
  }
  return backup
}

test('tilted two-link arm solves both joint stops, local offsets and straight-arm singularities', () => {
  const items: Instance[] = [
    { ...base, x: 11, y: 4, z: 12, angle_x: 90, angle: 90 },
    { ...row, mate: 1, spin_min: -90, spin_max: 90 },
    { ...row, x: 30, parent: 2, mate: 1, spin_min: 0, spin_max: 180 },
    { ...row, parent: 3, mate: 2, travel_min: -8, travel_max: 8 },
    { ...row, mate: 5, spin: 32, travel: -8, cross_travel: 3 },
  ]
  const cos = (a: number) => Math.cos((a * Math.PI) / 180)
  const sin = (a: number) => Math.sin((a * Math.PI) / 180)
  // After the two base rotations, local X,Y,Z point along world Y,Z,X.
  function position(a: number, b: number, travel: number) {
    return { x: 11 + travel, y: 4 + 30 * cos(a) + 20 * cos(a + b), z: 12 + 30 * sin(a) + 20 * sin(a + b) }
  }
  for (const a of [-90, -15, 0, 73, 90]) {
    for (const b of [0, 55, 110, 180]) {
      const target = position(a, b, a < 0 ? 8 : -8)
      const posed = apply(items, 3, { ...zero, x: 20 }, target)
      const actual = position(posed[1].spin ?? 0, posed[2].spin ?? 0, posed[3].travel ?? 0)
      near(actual.x, target.x)
      near(actual.y, target.y)
      near(actual.z, target.z)
      assert.deepEqual(posed[4], items[4])
    }
  }
})

test('a rack drives the pinion backwards and observes dependent stops even outside the selected branch', () => {
  const items: Instance[] = [
    base,
    { ...row, mate: 1 },
    { ...row, mate: 7, driver: 2, ratio: -2 },
    { ...row, mate: 8, driver: 3, lead: 36, travel_min: -9, travel_max: 12 },
    { ...row, parent: 4, z: 2 },
  ]
  const posed = apply(items, 4, zero, { ...zero, x: 12, z: 2 })
  near(posed[1].spin!, -60)
  assert.deepEqual(posed.slice(2), items.slice(2))
  near(cad.placements(posed)[16], 12)
  assert.throws(() => cad.reachPoint(items, 4, zero, { ...zero, x: 12.0001, z: 2 }), /No pose/)
  assert.throws(() => cad.reachPoint(items, 1, { ...zero, x: 5 }, { ...zero, y: 5 }), /No pose/)
})

test('a cam moves its guided roller with no changes to the passive joint definition', () => {
  const items: Instance[] = [
    base,
    { ...row, mate: 1 },
    {
      ...row,
      parent: 2,
      mate: 14,
      cam_base: 14,
      cam_nose: 14,
      cam_lift: 16,
      roller_radius: 5,
      travel_min: 19,
      travel_max: 35,
    },
  ]
  for (const x of [19, 25, 32, 35]) {
    const posed = apply(items, 2, zero, { ...zero, x })
    assert.deepEqual(posed[2], items[2])
    near(cad.placements(posed)[8], x)
  }
  assert.throws(() => cad.reachPoint(items, 2, zero, { ...zero, x: 18 }), /No pose/)
})

test('a tilted screw retains unwrapped spin through project JSON and solid export', () => {
  const items: Instance[] = [
    base,
    { ...row, mate: 4, lead: -6, angle_y: 90, spin_min: -1080, spin_max: 1080 },
  ]
  const local = { ...zero, x: 10 }
  const target = { ...zero, x: 18, z: -10 }
  const solved = apply(items, 1, local, target)
  near(solved[1].spin!, -1080)
  const features = [feature({ width: 5, length: 5, depth: 3 })]
  const doc = readProject(JSON.stringify({ ...empty(), features, instances: solved }))
  assert.deepEqual(doc.instances, solved)
  assert.deepEqual(cad.reachPoint(doc.instances, 1, local, target).changes, [])
  const solid = cad.build(doc.features, doc.instances)!
  near(solid.volume, 150)
  near(solid.box.max[0], 21)
  assert.equal(solid.topology.shells, 2)
  assert.doesNotMatch(new TextDecoder().decode(cad.step(solid)), /NaN|Infinity/)
  assert.ok(cad.stl(solid).length > 84)
})

test('missing, suppressed, invalid, over-budget and immobile chains produce no usable edit', () => {
  const items: Instance[] = [base, { ...row, mate: 1 }]
  assert.throws(() => cad.reachPoint(items, 0, zero, zero), /independent/)
  assert.throws(() => cad.reachPoint(items, 1, zero, { ...zero, x: 1 }), /No pose/)
  for (const x of [Infinity, NaN, -10000.1]) {
    assert.throws(() => cad.reachPoint(items, 1, zero, { ...zero, x }), /coordinates/)
    assert.throws(() => cad.reachPoint(items, 1, { ...zero, x }, zero), /coordinates/)
  }
  for (const index of [-1, 2, 1.2])
    assert.throws(() => cad.reachPoint(items, index, zero, zero), /active instance/)
  assert.throws(
    () => cad.reachPoint([base, { ...items[1], suppressed: true }], 1, zero, zero),
    /active instance/,
  )
  assert.throws(() => cad.reachPoint([base, { ...items[1], parent: 2 }], 1, zero, zero))
  const long = [base, ...Array.from({ length: 9 }, (_, i) => ({ ...row, parent: i + 1, mate: 5 }))]
  assert.throws(() => cad.reachPoint(long, 9, zero, zero), /at most 24/)
})
