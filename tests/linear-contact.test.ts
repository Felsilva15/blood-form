import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, type Instance, type Project } from '../src/project.ts'
import { motionProject } from './motion-project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
const pose = { x: 0, y: 0, z: 0, angle: 0 }

test('a swept stop adds a verified witness to the CSV while preserving requested placements', async () => {
  const doc = await motionProject('Narrow travel stop')
  const original = structuredClone(doc)
  for (const samples of [2, 4, 11]) {
    const result = cad.jointSweep(doc, 1, 1, samples)
    assert.equal(result.rows.length, samples)
    assert.equal(result.affected, 0)
    assert.equal(result.first_hit, 0)
    assert.equal(result.between.length, 1)
    const [hit] = result.between
    assert.deepEqual([hit.first, hit.second], [1, 2])
    near(hit.position, 17.25)
    near(hit.volume, 96)
    const entry = result.csv
      .split('\r\n')
      .find((line) => line.includes(',Between,'))!
      .split(',')
    assert.equal(entry.length, 18)
    near(+entry[3], 17.25)
    near(+entry[7], 96)
    const limit = cad.jointLimits(doc, 1, 1, samples)
    near(limit.upper.clear, 15.25, 0.00011)
    assert.ok(limit.upper.blocked > 15.25)
    assert.equal(limit.lower.reason, 0)
  }
  assert.equal(cad.jointSweep(doc, 1, 1, 101).between.length, 0)
  assert.deepEqual(doc, original)
})

test('oblique motion with a spun rectangular blade and a tilted datum projects the full support', async () => {
  const doc = await motionProject('Narrow travel stop')
  Object.assign(doc.instances[0], { angle: 54, angle_x: 40, angle_y: 16 })
  Object.assign(doc.instances[1], { spin: 30 })
  const projected = 1.5 * Math.cos(Math.PI / 6) + 6 * Math.sin(Math.PI / 6)
  const stop = 17.25 - 0.5 - projected
  near(cad.jointLimits(doc, 1, 1, 2).upper.clear, stop, 0.00011)
  const result = cad.jointSweep(doc, 1, 1, 2)
  assert.equal(result.between.length, 1)
  near(result.between[0].position, 17.25)
  // Face contact parallel to the whole stroke has zero volume.
  doc.instances[1].z = 10
  assert.equal(cad.jointSweep(doc, 1, 1, 2).between.length, 0)
  assert.equal(cad.jointLimits(doc, 1, 1, 2).applicable, false)
})
test('an oblique spherical pass finds the chord entry and rejects a tangent', () => {
  const doc = {
    features: [feature({ shape: 7, width: 5 })],
    instances: [
      { ...pose, fixed: true },
      { ...pose, x: -27, y: 3, parent: 1, mate: 6, travel_min: 0, travel_max: 100 },
    ],
  }
  near(cad.jointLimits(doc, 1, 1, 2).upper.clear, 23, 0.00011)
  near(cad.jointSweep(doc, 1, 1, 2).between[0].position, 27)
  doc.instances[1].y = 5
  assert.deepEqual(cad.jointSweep(doc, 1, 1, 2).between, [])
})
test('two unsampled annular crossings are distinct and a pin entirely inside the bore remains clear', () => {
  const doc: Pick<Project, 'features' | 'components' | 'instances'> = {
    features: [feature({ shape: 8, width: 20, length: 16, depth: 4 })],
    components: [{ name: 'Pin', material: 'Brass', features: [feature({ shape: 1, width: 2, depth: 3 })] }],
    instances: [
      { ...pose, fixed: true },
      { ...pose, parent: 1, component: 1, mate: 5, cross_min: -100, cross_max: 100 },
    ],
  }
  const report = cad.jointSweep(doc, 1, 2, 3)
  assert.equal(report.affected, 0)
  assert.equal(report.between.length, 2)
  for (const [i, row] of report.between.entries()) {
    near(row.position, i === 0 ? -9 : 9)
    near(row.volume, 3 * Math.PI)
  }
  const bounds = cad.jointLimits(doc, 1, 2, 2)
  near(bounds.lower.clear, -7, 0.00011)
  near(bounds.upper.clear, 7, 0.00011)
  Object.assign(doc.instances[1], { cross_min: -7, cross_max: 7 })
  assert.equal(cad.jointSweep(doc, 1, 2, 2).between.length, 0)
})
test('a child moved by an offset connector reports its outer pair and suppression removes only its solid', async () => {
  const doc = await motionProject('Narrow travel stop')
  Object.assign(doc.instances[1], { joint_rz: 90, y: -17.25, x: 0, z: 15 })
  doc.instances.push({ ...pose, z: -15, parent: 2, component: 1 })
  const limit = cad.jointLimits(doc, 1, 1, 2)
  near(limit.upper.clear, 17.25 - 8 - 6, 0.00011)
  assert.deepEqual([limit.upper.first, limit.upper.second], [1, 3])
  doc.instances[2].suppressed = true
  assert.equal(cad.jointSweep(doc, 1, 1, 2).between.length, 0)
})
test('both closed-loop branches follow the rocker through all 361 input angles', async () => {
  const doc = await motionProject('Six-bar crosshead')
  const rows = doc.instances
  for (const branch of [1, 2]) {
    rows[2].branch = branch
    for (const slide of [1, 2]) {
      rows[4].branch = slide
      for (let spin = -180; spin <= 180; spin++) {
        rows[1].spin = spin
        const p = cad.placements(rows)
        const heading = (p[15] * Math.PI) / 180
        const x = 48 + 15 * Math.cos(heading)
        const y = 15 * Math.sin(heading)
        near(p[16], x)
        near(p[17], y)
        near(p[20], x + (slide === 1 ? 1 : -1) * Math.sqrt(39 * 39 - y * y))
        near(p[21], 0)
      }
    }
  }
  rows[4].coupler_length = 1
  assert.throws(() => cad.jointSweep(doc, 1, 0, 11))
})
test('a second four-bar closes on the first rocker while a moving coupler cannot act as a fixed pivot', async () => {
  const doc = await motionProject('Six-bar crosshead')
  const rows: Instance[] = doc.instances.slice(0, 4)
  rows.push({ ...rows[2], parent: 4, z: 9 }, { ...rows[3], parent: 5, z: 13.5 })
  for (let spin = -180; spin <= 180; spin++) {
    rows[1].spin = spin
    const p = cad.placements(rows)
    const pin = (i: number, length: number) => [
      p[i] + length * Math.cos((p[i + 3] * Math.PI) / 180),
      p[i + 1] + length * Math.sin((p[i + 3] * Math.PI) / 180),
    ]
    const start = pin(12, 12)
    near(start[0], p[16])
    near(start[1], p[17])
    near(p[20], 96)
    near(p[21], 0)
    const a = pin(16, 45),
      b = pin(20, 27)
    near(a[0], b[0])
    near(a[1], b[1])
  }
  rows[4].parent = 3
  assert.throws(() => cad.placements(rows))
})
