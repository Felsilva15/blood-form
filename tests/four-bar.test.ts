import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeInstance, type Instance } from '../src/project.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const row = { x: 0, y: 0, z: 0, angle: 0 }
const loop = (spin = 0, branch = 1): Instance[] => [
  { ...row, fixed: true },
  { ...row, parent: 1, mate: 1, z: 4, spin },
  {
    ...row,
    parent: 2,
    mate: 10,
    z: 4,
    crank_radius: 12,
    coupler_length: 45,
    rocker_length: 27,
    pivot_x: 48,
    pivot_y: 0,
    branch,
  },
  { ...row, parent: 3, mate: 11 },
]
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-7, x + ' != ' + y)
test('four-bar closure retains both signed solutions and follows the active crank', () => {
  for (const side of [1, 2]) {
    const p = cad.placements(loop(0, side))
    near(p[8], 12)
    near(p[9], 0)
    near(p[10], 8)
    near(p[12], 48)
    near(p[13], 0)
    near(p[14], 4)
    near(p[15], side === 1 ? 90 : -90)
  }
})
test('independent crank motion and both branches close at every degree', () => {
  for (const branch of [1, 2])
    for (let spin = -180; spin <= 180; spin++) {
      const p = cad.placements(loop(spin, branch))
      const cos = (a: number) => Math.cos((a * Math.PI) / 180)
      const sin = (a: number) => Math.sin((a * Math.PI) / 180)
      near(p[8], 12 * cos(spin))
      near(p[9], 12 * sin(spin))
      near(p[12], 48)
      near(p[13], 0)
      const x = p[8] + 45 * cos(p[11]),
        y = p[9] + 45 * sin(p[11])
      near(x, 48 + 27 * cos(p[15]))
      near(y, 27 * sin(p[15]))
      assert.equal((48 - p[8]) * (y - p[9]) + p[9] * (x - p[8]) > 0, branch === 1)
    }
})
test('four-bar motion sweeps retain solved poses, and crossing a toggle aborts a whole study', () => {
  const doc = { ...empty(), features: [feature({ width: 2, length: 2, depth: 1 })], instances: loop() }
  const report = cad.jointSweep(doc, 1, 0, 9)
  const csv = report.csv
    .trim()
    .split('\r\n')
    .slice(1)
    .map((s) => s.split(','))
  assert.equal(report.rows.length, 9)
  for (let i = 0; i < 9; i++) {
    const p = cad.placements(loop(-180 + 45 * i))
    for (const j of [2, 3]) {
      const fields = csv.find((r) => +r[0] === i + 1 && r[4] === 'Placement' && +r[5] === j + 1)!
      near(+fields[9], p[4 * j])
      near(+fields[10], p[4 * j + 1])
      near(+fields[14], p[4 * j + 3])
    }
  }
  doc.instances[2].pivot_x = 60
  assert.equal(cad.placements(doc.instances).length, 16)
  assert.throws(() => cad.jointSweep(doc, 1, 0, 9))
})
test('four-bar v1 storage, linked placements, STEP, snapshots and suppression agree on member identity', () => {
  const features = [feature({ width: 8, length: 3, depth: 2 })]
  const arm = { name: 'Lever', material: 'Steel' as const, features }
  const instances = loop(37, 2)
  instances[2].component = 1
  instances[0].suppressed = true
  instances[3].suppressed = true
  instances.push({ ...row, x: 27, parent: 4 })
  const raw = {
    ...empty(),
    name: 'Crank',
    features,
    components: [arm],
    instances,
    start_in_assembly: true,
    assembly_configurations: [
      { name: 'Drive', instances: loop(), materials: ['Steel'], material: 'Aluminum' },
    ],
  }
  const saved = readProject(JSON.stringify(raw))
  assert.deepEqual(saved.instances, instances)
  assert.deepEqual(saved.assembly_configurations, raw.assembly_configurations)
  const part = cad.build(features, saved.instances, saved.components)!
  assert.equal(part.topology.shells, 3)
  const step = new TextDecoder().decode(cad.step(part))
  assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 3)
  near(part.volume, 3 * 8 * 3 * 2)
  const nested = { name: 'Motion', material: 'Brass' as const, features, components: [arm], instances }
  const result = cad.build([], [{ ...row, angle_x: 16, component: 1 }], [nested])!
  near(result.volume, part.volume)
  const poses = cad.placements(instances)
  near(poses[16], poses[8] + 45 * Math.cos((poses[11] * Math.PI) / 180))
  near(poses[17], poses[9] + 45 * Math.sin((poses[11] * Math.PI) / 180))
  const free = structuredClone(instances)
  for (const idx of [2, 3]) Object.assign(free[idx], cad.rebase(instances, idx, 0))
  cad.placements(free).forEach((v, i) => near(v, poses[i]))
})
test('reject singular, mixed, incomplete and incorrectly grounded loops before placement and on load', () => {
  for (const updates of [
    { pivot_x: 0 },
    { pivot_x: 12 },
    { pivot_x: 30 },
    { pivot_x: 84 },
    { pivot_x: 85 },
    { coupler_length: 0 },
    { rocker_length: -1 },
    { branch: 3 },
    { spin: 4 },
    { mirror_axis: 1 },
    { x: 3 },
    { angle_y: 10 },
    { parent: 1 },
  ]) {
    const items = loop()
    Object.assign(items[2], updates)
    assert.throws(() => cad.placements(items))
  }
  const raw = { ...empty(), features: [feature({ width: 8, length: 4, depth: 1 })], instances: loop() }
  for (const mutate of [
    (x: Instance[]) => x.pop(),
    (x: Instance[]) => (x[3].parent = 2),
    (x: Instance[]) => (x[0].branch = 1),
    (x: Instance[]) => (x[2].branch = 0),
  ]) {
    const bad = structuredClone(raw)
    mutate(bad.instances)
    assert.throws(() => readProject(JSON.stringify(bad)))
    assert.throws(() => cad.placements(bad.instances))
  }
})

test('a gear can drive the loop while passive angles report motion in the input plane', () => {
  const instances = loop()
  instances.splice(1, 0, { ...row, z: 14, parent: 1, mate: 1, spin: 30 })
  Object.assign(instances[2], { mate: 7, driver: 2, ratio: -2 })
  instances[3].parent = 3
  instances[4].parent = 4
  const expected = cad.placements(loop(-60))
  cad
    .placements(instances)
    .slice(12)
    .forEach((n, i) => near(n, expected[8 + i]))
  const doc = { ...empty(), features: [feature({ width: 2, length: 2, depth: 1 })], instances }
  instances[1].spin_min = 0
  instances[1].spin = 0
  instances[1].spin_max = 45
  const sweep = cad.jointSweep(doc, 1, 0, 2)
  const initial = sweep.csv.split('\r\n')[5].split(',')
  near(+initial[14], 90)
  near(+initial[15], 90)
})

test('saved loops cannot be truncated and earlier deletions preserve the pair', () => {
  const doc = { ...empty(), features: [feature({ width: 2, length: 2, depth: 1 })], instances: loop() }
  const saved = {
    name: 'Close loop',
    material: doc.material,
    materials: [],
    instances: structuredClone(doc.instances),
  }
  for (const i of [0, 1, 2, 3]) assert.throws(() => removeInstance(doc, i))
  const free = { ...doc, instances: loop().map(() => ({ ...row })), assembly_configurations: [saved] }
  assert.throws(() => removeInstance(free, 3))
  assert.equal(free.instances.length, 4)
  const positions = cad.placements(doc.instances)
  doc.instances.unshift({ ...row })
  for (const part of doc.instances) if (part.parent) part.parent++
  removeInstance(doc, 0)
  assert.deepEqual(cad.placements(doc.instances), positions)
})
