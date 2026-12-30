import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, type Instance } from '../src/project.ts'
const e = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const o = { x: 0, y: 0, z: 0, angle: 0 }
const block = feature({ width: 10, length: 6, depth: 2 })
function blocks(): Instance[] {
  return [
    { ...o, z: -7, fixed: true },
    { ...o, z: 7, parent: 1, mate: 2, travel: 0.4, travel_min: -12, travel_max: 12 },
    { ...o, parent: 1, z: 13 },
  ]
}
test('two-sided limits find first overlap on each side despite clear extreme poses', () => {
  const doc = { features: [block], instances: blocks() }
  const before = structuredClone(doc)
  const report = e.jointLimits(doc, 1, 1, 16)
  assert.deepEqual(doc, before)
  assert.equal(report.current, 0.4)
  assert.equal(report.applicable, true)
  assert.ok(report.lower.clear >= -5 && report.lower.clear < -4.9998)
  assert.ok(report.upper.clear <= 4 && report.upper.clear > 3.9998)
  for (const edge of [report.lower, report.upper]) {
    assert.equal(edge.reason, 1)
    doc.instances[1].travel = edge.clear
    assert.deepEqual(e.interference(doc.features, doc.instances), [])
    doc.instances[1].travel = edge.blocked
    const [hit] = e.interference(doc.features, doc.instances)
    assert.equal(hit.first + 1, edge.first)
    assert.equal(hit.second + 1, edge.second)
  }
})

const close = (measured: number, reference: number) =>
  assert.ok(Math.abs(measured - reference) < 0.00011, measured + ' vs ' + reference)
test('a pin slides across a tilted through bore, with clearance inside and outside the ring', () => {
  const doc = {
    features: [feature({ shape: 8, width: 24, length: 16, depth: 4 })],
    components: [
      { name: 'Pin', material: 'Steel' as const, features: [feature({ shape: 1, width: 4, depth: 6 })] },
    ],
    instances: [
      { ...o, angle_x: 48, angle_y: -11, angle: 26, fixed: true },
      { ...o, parent: 1, component: 1, mate: 5, z: -1, cross_travel: 2, cross_min: -20, cross_max: 20 },
    ],
  }
  const report = e.jointLimits(doc, 1, 2, 21)
  assert.equal(report.low_key, 'cross_min')
  assert.equal(report.high_key, 'cross_max')
  close(report.lower.clear, -6)
  close(report.upper.clear, 6)
  assert.equal(report.lower.reason, 1)
  assert.equal(report.upper.reason, 1)
  assert.ok(report.lower.blocked < -6 && report.upper.blocked > 6)
})

test('motion links follow a tilted pivot and distinguish linked motion stops from part overlap', () => {
  const items: Instance[] = [
    { ...o, angle: 23, angle_y: 17, angle_x: -33, suppressed: true },
    { ...o, z: 8, parent: 1, mate: 1, spin_min: -90, spin_max: 90 },
    {
      ...o,
      parent: 1,
      mate: 5,
      driver: 2,
      link_source: 1,
      link_target: 3,
      ratio: -0.25,
      cross_min: -7,
      cross_max: 40,
    },
    { ...o, y: 18, parent: 1 },
    { ...o, y: -8, parent: 1, suppressed: true },
  ]
  const doc = { features: [block], instances: items }
  const report = e.jointLimits(doc, 1, 0, 23)
  assert.equal(report.low_key, 'spin_min')
  close(report.lower.clear, -48)
  assert.deepEqual([report.lower.reason, report.lower.first, report.lower.second], [1, 3, 4])
  close(report.upper.clear, 28)
  assert.equal(report.upper.reason, 2)
  assert.ok(report.upper.blocked > 28)
  assert.throws(() => e.jointLimits(doc, 2, 2, 10), /independent/)
  items[1].spin_min = report.lower.clear
  items[1].spin_max = report.upper.clear
  assert.equal(e.jointSweep(doc, 1, 0, 41).affected, 0)
})

test('nested leaves trigger contacts on their root pair with no self pair inside a rigid unit', () => {
  const doc = {
    features: [block],
    components: [
      {
        name: 'Fork',
        material: 'Brass' as const,
        features: [block],
        components: [],
        instances: [
          { ...o, x: -20 },
          { ...o, x: 20 },
          { ...o, suppressed: true },
        ],
      },
    ],
    instances: [
      { ...o, component: 1, fixed: true, angle_x: 55, angle_y: -25, angle: 13 },
      { ...o, parent: 1, mate: 6, travel_min: -40, travel_max: 40 },
    ],
  }
  const report = e.jointLimits(doc, 1, 1, 30)
  for (const edge of [report.lower, report.upper]) {
    assert.deepEqual([edge.first, edge.second], [1, 2])
    close(Math.abs(edge.clear), 10)
  }
})

test('an offset faceted lever rotates into a wall without relying on axis-aligned bounds', () => {
  const doc = {
    features: [feature({ width: 6, length: 40, depth: 3, x: 11 })],
    components: [
      {
        name: 'Lever',
        material: 'Brass' as const,
        features: [feature({ width: 10, length: 2, depth: 3, x: 5 })],
      },
    ],
    instances: [
      { ...o, fixed: true },
      { ...o, parent: 1, mate: 1, component: 1, spin: 90, spin_min: 0, spin_max: 180 },
    ],
  }
  const r = e.jointLimits(doc, 1, 0, 14)
  // In the first quadrant the rightmost corner reaches x=10 cos(a)+sin(a).
  const expected = ((Math.atan(0.1) + Math.acos(8 / Math.sqrt(101))) * 180) / Math.PI
  close(r.lower.clear, expected)
  assert.equal(r.lower.reason, 1)
  assert.equal(r.upper.reason, 0)
  assert.equal(r.upper.clear, 180)
})

test('a screw and a rack translate from the unwrapped input and obey the resulting stops', () => {
  const screw = {
    features: [feature({ shape: 1, width: 10, depth: 2 })],
    instances: [
      { ...o, fixed: true },
      { ...o, parent: 1, z: 5, mate: 4, spin: 43, lead: -2, spin_min: -720, spin_max: 900 },
    ],
  }
  const spin = e.jointLimits(screw, 1, 0, 18)
  assert.equal(spin.lower.reason, 0)
  close(spin.upper.clear, 540)
  const rack = {
    features: [block],
    instances: [
      { ...o, fixed: true, x: 24 },
      { ...o, parent: 1, z: 15, mate: 1, spin_min: -180, spin_max: 180 },
      { ...o, parent: 1, mate: 8, driver: 2, lead: 72, x: -24 },
    ],
  }
  const r = e.jointLimits(rack, 1, 0, 20)
  close(r.upper.clear, 70)
  assert.deepEqual([r.upper.first, r.upper.second], [1, 3])
})

test('a narrow obstacle between samples limits travel before a second wider obstruction', () => {
  const doc = {
    features: [feature({ width: 2, length: 2, depth: 2 })],
    components: [
      { name: 'Wall', material: 'Steel' as const, features: [feature({ width: 20, length: 2, depth: 2 })] },
    ],
    instances: [
      { ...o, x: 17.25, fixed: true },
      { ...o, x: -17.25, parent: 1, mate: 6, travel_min: -50, travel_max: 100 },
    ] as Instance[],
  }
  const coarse = e.jointLimits(doc, 1, 1, 4)
  assert.equal(coarse.applicable, true)
  assert.equal(coarse.upper.reason, 1)
  close(coarse.upper.clear, 15.25)
  close(e.jointLimits(doc, 1, 1, 40).upper.clear, 15.25)
  doc.instances.push({ ...o, x: 80, component: 1 })
  const report = e.jointLimits(doc, 1, 1, 4)
  close(report.upper.clear, 15.25)
  assert.deepEqual([report.upper.first, report.upper.second], [1, 2])
})

test('touching at both ends creates no editable range, and suppressed stops do not limit movement', () => {
  const doc = { features: [block], instances: blocks() }
  Object.assign(doc.instances[1], { travel: 0, z: 2 })
  doc.instances[2].z = 4
  const blocked = e.jointLimits(doc, 1, 1, 24)
  assert.equal(blocked.applicable, false)
  assert.equal(blocked.lower.clear, 0)
  assert.equal(blocked.upper.clear, 0)
  doc.instances[2].suppressed = true
  const one = e.jointLimits(doc, 1, 1, 24)
  assert.equal(one.applicable, true)
  assert.equal(one.upper.reason, 0)
  assert.equal(one.upper.clear, 12)
  assert.equal(one.lower.clear, 0)
  doc.instances[1].travel_min = 0
  assert.equal(e.jointLimits(doc, 1, 1, 24).applicable, false)
})

test('reject existing interference, malformed controls, missing references and oversized work', () => {
  const doc = { features: [block], instances: blocks() }
  for (const [driver, axis, samples] of [
    [1, 1, 0],
    [1, 1, 102],
    [1, 1, 2.5],
    [1, 7, 10],
    [-1, 0, 10],
    [1, NaN, 10],
    [0, 0, 10],
    [3, 1, 10],
    [1, 0, 10],
  ]) {
    assert.throws(() => e.jointLimits(doc, driver, axis, samples), /independent/)
  }
  doc.instances[1].travel = 4.5
  assert.throws(() => e.jointLimits(doc, 1, 1, 20), /current pose/)
  doc.instances[1].travel = 0.4
  doc.instances[1].component = 1
  assert.throws(() => e.jointLimits(doc, 1, 1, 24))
  doc.instances = blocks()
  for (let i = 0; i < 15; i++) doc.instances.push({ ...o, x: 50 + 20 * i })
  assert.throws(() => e.jointLimits(doc, 1, 1, 101), /8,192/)
})

test('a nearly tangent corner brackets contact with two reproducible witnesses despite sub-tolerance slivers', () => {
  const doc = {
    features: [feature({ width: 6, length: 40, depth: 3, x: 5.25 })],
    components: [
      {
        name: 'Arm',
        material: 'Brass' as const,
        features: [feature({ width: 3, length: 2, depth: 3, x: 1.5 })],
      },
    ],
    instances: [
      { ...o, fixed: true },
      { ...o, parent: 1, mate: 1, component: 1, spin: 90, spin_min: 0, spin_max: 180 },
    ] as Instance[],
  }
  const { lower } = e.jointLimits(doc, 1, 0, 24)
  const expected = ((Math.atan(1 / 3) + Math.acos(2.25 / Math.sqrt(10))) * 180) / Math.PI
  close(lower.clear, expected)
  assert.ok(lower.blocked < expected)
  doc.instances[1].spin = lower.blocked
  assert.equal(e.interference(doc.features, doc.instances, doc.components).length, 1)
  doc.instances[1].spin = lower.clear
  assert.equal(e.interference(doc.features, doc.instances, doc.components).length, 0)
})
