import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeInstance, type Instance } from '../src/project.ts'
const e = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const neutral = { x: 0, y: 0, z: 0, angle: 0 }
const baseCam = { cam_base: 14, cam_nose: 14, cam_lift: 16, roller_radius: 5 }
const drive = (spin = 0, inputs: Partial<Instance> = {}): Instance[] => [
  { ...neutral, fixed: true },
  { ...neutral, parent: 1, mate: 1, spin, z: 5 },
  { ...neutral, parent: 2, mate: 14, ...baseCam, ...inputs },
]
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-7, x + ' vs ' + y)
test('roller radius is a normal offset along the cam flank, not a radial lift', () => {
  const p = e.placements(drive(60))
  near(p[8], 38 / Math.sqrt(3))
  near(p[9], 0)
  near(p[10], 5)
  near(p[11], 0)
})

// Independent containment oracle. The convex hull of two circles is the
// union of their linearly interpolated disks. Minimize power over that family.
function minPower(
  x: number,
  y: number,
  theta: number,
  base: number,
  nose: number,
  lift: number,
  roller: number,
) {
  const dx = (base + lift - nose) * Math.cos(theta)
  const dy = (base + lift - nose) * Math.sin(theta)
  const dr = nose - base
  const r = base + roller
  const t = Math.min(1, Math.max(0, (dx * x + dy * y + dr * r) / (dx * dx + dy * dy - dr * dr)))
  return (x - dx * t) ** 2 + (y - dy * t) ** 2 - (r + dr * t) ** 2
}
const rad = Math.PI / 180
test('a full turn stays on the outer envelope for unequal radii, offset guides and knife edges', () => {
  for (const [cam_base, cam_nose, cam_lift, roller_radius, slide_angle, slide_offset] of [
    [14, 14, 16, 5, 0, 0],
    [16, 5, 14, 3, 37, -6],
    [9, 6, 13, 0, -14, 8],
    [11, 15, 10, 1, 170, 3],
  ]) {
    for (let spin = -180; spin <= 180; spin++) {
      const rows = drive(spin, { cam_base, cam_nose, cam_lift, roller_radius, slide_angle, slide_offset })
      Object.assign(rows[1], { x: 33, y: -26, angle: 75 })
      const a = (75 + slide_angle) * rad
      const p = e.placements(rows)
      const travel = (p[8] - 33) * Math.cos(a) + (p[9] + 26) * Math.sin(a)
      const across = (p[9] + 26) * Math.cos(a) - (p[8] - 33) * Math.sin(a)
      near(across, slide_offset)
      near(Math.cos(p[11] * rad), Math.cos(a))
      near(Math.sin(p[11] * rad), Math.sin(a))
      const gap = (v: number) =>
        minPower(v, across, (spin - slide_angle) * rad, cam_base, cam_nose, cam_lift, roller_radius)
      near(gap(travel), 0)
      assert.ok(gap(travel - 0.001) < 0 && gap(travel + 0.001) > 0)
    }
  }
})

const stock = feature({ width: 8, length: 6, depth: 2 })
const project = (instances: Instance[]) => ({
  ...empty(),
  features: [stock],
  instances,
  start_in_assembly: true,
})
test('a follower tracks a driven gear through suppressed datums and carries attached parts', () => {
  const rows = drive(0, { slide_angle: 15 })
  rows.splice(1, 0, { ...neutral, parent: 1, mate: 1, spin: 25, suppressed: true })
  Object.assign(rows[2], { mate: 7, driver: 2, ratio: -2, suppressed: true })
  Object.assign(rows[3], { parent: 3 })
  rows.push({ ...neutral, parent: 4, x: 12, z: 3 })
  const p = e.placements(rows)
  const direct = e.placements(drive(-50, { slide_angle: 15 }))
  near(p[12], direct[8])
  near(p[13], direct[9])
  near(p[16], direct[8] + 12 * Math.cos(15 * rad))
  near(p[17], direct[9] + 12 * Math.sin(15 * rad))
  near(p[18], 8)
  const model = e.build([stock], rows)!
  assert.equal(model.topology.shells, 3)
  const bytes = e.assemblyStep(project(rows))
  const d = readProject(e.importStepAssembly(bytes))
  const restored = e.build(d.features, d.instances, d.components)!
  near(restored.volume, model.volume)
  model.centroid.forEach((c, i) => near(c, restored.centroid[i]))
  Object.assign(rows[0], { x: 25, y: -64, z: 17, angle_x: 71, angle_y: 90, angle: -13 })
  Object.assign(rows[2], { angle_x: -42, angle_y: 18, angle: 74 })
  const nested = {
    name: 'Cam',
    material: 'Steel' as const,
    features: [stock],
    instances: rows,
    components: [],
  }
  const installed = e.build([], [{ ...neutral, angle_y: 46, component: 1 }], [nested])!
  near(installed.volume, model.volume)
  const detached = structuredClone(rows)
  Object.assign(detached[3], e.rebase(rows, 3, 0))
  const solved = e.placements(rows, true)
  e.placements(detached, true).forEach((v, i) => near(v, solved[i]))
})
test('sweeps resolve travel, accept both stops and refuse out-of-range samples', () => {
  const rows = drive(90, { travel_min: 19, travel_max: 35 })
  const run = () => e.jointSweep(project(rows), 1, 0, 5)
  const report = run()
  const travel = report.csv
    .split('\r\n')
    .filter((s) => s.includes(',Placement,3,'))
    .map((s) => Number(s.split(',')[16]))
  assert.equal(travel.length, 5)
  travel.forEach((value, i) => near(value, i === 2 ? 35 : 19))
  rows[2].travel_max = 34
  near(e.placements(rows)[8], 19)
  assert.throws(run)
  assert.throws(() => e.jointSweep(project(rows), 2, 0, 5))
})

test('v1 persistence includes cam dimensions, optional knife edge and configuration snapshots', () => {
  const rows = drive(120, { slide_offset: 2, slide_angle: -25 })
  delete rows[2].roller_radius
  const saved = {
    ...project(rows),
    assembly_configurations: [{ name: 'High', instances: drive(), materials: [], material: 'Brass' }],
  }
  const restored = readProject(JSON.stringify(saved))
  assert.deepEqual(restored.instances, rows)
  assert.deepEqual(restored.assembly_configurations, saved.assembly_configurations)
  assert.deepEqual(
    e.placements(restored.instances),
    e.placements(drive(120, { slide_offset: 2, slide_angle: -25, roller_radius: 0 })),
  )
  assert.throws(() => removeInstance(restored, 1))
  const detached = structuredClone(rows)
  Object.assign(detached[2], e.rebase(rows, 2, 0))
  const doc = readProject(JSON.stringify(project(detached)))
  assert.equal(doc.instances[2].cam_lift, undefined)
  assert.equal(doc.instances[2].parent, undefined)
})

test('refuse tangent or missed guides, nested circles, invalid drive chains and independent motion', () => {
  for (const bad of [
    { cam_base: 0 },
    { cam_lift: -1 },
    { cam_nose: 0 },
    { cam_nose: 22 },
    { cam_nose: 23 },
    { roller_radius: -1 },
    { slide_offset: -19 },
    { slide_offset: 20 },
    { slide_angle: 10001 },
    { travel_max: 34.99999 },
    { travel_min: 36 },
    { x: 3 },
    { angle: 20 },
    { parent: 0 },
    { parent: 1 },
    { spin: 1 },
    { travel: 1 },
    { crank_radius: 1 },
    { branch: 1 },
    { mirror_axis: 1 },
    { ratio: 2 },
    { driver: 1 },
  ])
    assert.throws(() => e.placements(drive(0, bad)))
  for (const action of [
    (r: Instance[]) => delete r[2].cam_lift,
    (r: Instance[]) => (r[0].cam_base = 2),
    (r: Instance[]) => (r[2].coupler_length = 40),
    (r: Instance[]) => (r[2].parent = 1),
  ]) {
    const rows = drive()
    action(rows)
    assert.throws(() => readProject(JSON.stringify(project(rows))))
    assert.throws(() => e.placements(rows))
  }
  const free = drive()
  free[0].fixed = false
  assert.throws(() => e.placements(free))
  free[0].fixed = true
  free[1].mate = 2
  assert.throws(() => e.placements(free))
})
