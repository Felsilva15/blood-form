import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeInstance, type Instance } from '../src/project.ts'
const e = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = { x: 0, y: 0, z: 0, angle: 0 }
const rows = (): Instance[] => [
  { ...p, fixed: true },
  { ...p, parent: 1, mate: 2, travel: 8, travel_min: 0, travel_max: 10 },
  {
    ...p,
    parent: 1,
    mate: 1,
    x: 20,
    spin: 10,
    driver: 2,
    link_source: 2,
    link_target: 1,
    ratio: -6,
    drive_zero: 3,
  },
  {
    ...p,
    parent: 1,
    mate: 5,
    x: 10,
    travel: 4,
    cross_travel: 1,
    driver: 3,
    link_source: 1,
    link_target: 3,
    ratio: 0.5,
  },
]
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
test('links use resolved coordinates with signed ratios and nonzero datums', () => {
  const v = e.placements(rows())
  near(v[11], -20)
  near(v[12], 14)
  near(v[13], -9)
})
const stock = feature({ width: 4, length: 5, depth: 1 })
const project = (instances: Instance[]) => ({
  ...empty(),
  features: [stock],
  instances,
  start_in_assembly: true,
})
const same = (a: Instance[], b: Instance[]) => {
  const p = e.placements(a, true)
  e.placements(b, true).forEach((x, i) => near(x, p[i]))
}
test('reparenting captures the current 3D pose without changing linked coordinates', () => {
  const a = rows()
  Object.assign(a[0], { angle_x: 35, angle_y: 80, angle: -26 })
  Object.assign(a[1], { angle_x: 14, angle_y: 15, angle: 24 })
  Object.assign(a[2], { angle_x: 28, angle_y: -42 })
  Object.assign(a[3], { angle_x: 23, angle_y: 87, spin: 5 })
  for (const [i, parent] of [
    [2, 2],
    [3, 3],
    [3, 0],
  ]) {
    const b = structuredClone(a)
    Object.assign(b[i], e.rebase(a, i, parent))
    same(a, b)
    if (parent) {
      assert.equal(b[i].driver, a[i].driver)
      assert.equal(b[i].link_target, a[i].link_target)
      const previous = e.placements(b)
      b[1].travel = 9
      assert.notDeepEqual(e.placements(b), previous)
    } else assert.equal(b[i].link_source, undefined)
  }
})
test('attach, change both axes, release and keep the other freedoms', () => {
  const r = rows()
  const attached = structuredClone(r)
  const follower = attached[3]
  Object.assign(follower, e.motionLink(attached, 3, 2, 2, 1))
  same(r, attached)
  near(follower.drive_zero!, 8)
  near(follower.cross_travel!, -9)
  attached[1].travel = 10
  near(e.placements(attached)[15], 1)
  const released = structuredClone(attached)
  Object.assign(released[3], e.motionLink(released, 3))
  same(attached, released)
  assert.equal(released[3].driver, undefined)
  near(released[3].spin!, 1)
  const linked = structuredClone(released)
  Object.assign(linked[3], e.motionLink(released, 3))
  same(released, linked)
  assert.equal(linked[3].driver, 2)
})
test('signed links can follow screw spin, rack travel, cam displacement and cross travel', () => {
  const r = rows()
  r.push({ ...p, mate: 4, parent: 1, link_source: 3, link_target: 1, driver: 4, ratio: 10, lead: 8 })
  near(e.placements(r)[18], -2)
  r.push({ ...p, mate: 8, parent: 1, driver: 5, lead: 16 })
  assert.throws(() => e.placements(r))
  r[5].driver = 3
  r.push({ ...p, mate: 2, parent: 1, link_source: 2, link_target: 2, driver: 6, ratio: 9 })
  near(e.placements(r)[26], -8)
  r.push({ ...p, mate: 14, parent: 3, cam_base: 14, cam_nose: 14, cam_lift: 16, roller_radius: 5 })
  r.push({ ...p, mate: 3, parent: 1, link_source: 2, link_target: 2, driver: 8, ratio: -1 })
  const pose = e.placements(r)
  near(pose[34], 20 - pose[28])
})
test('sweeps skip driven axes, export resolved cross travel and refuse the whole sweep on a missed stop', () => {
  const r = rows()
  const sweep = (driver = 1, axis = 1) => e.jointSweep(project(r), driver, axis, 3)
  const lines = sweep()
    .csv.split('\r\n')
    .filter((line) => line.includes(',Placement,4,'))
  assert.equal(lines.length, 3)
  for (const line of lines) {
    const fields = line.split(',').map(Number)
    near(fields[17], 1 + (10 - 6 * (fields[3] - 3)) * 0.5)
    near(fields[10], fields[17])
  }
  assert.throws(() => sweep(3, 2))
  assert.throws(() => sweep(2, 0))
  assert.equal(sweep(3, 0).rows.length, 3)
  r[3].cross_min = -10
  assert.throws(() => sweep())
})
test('saved variants preserve drivers, reject deletion and renumber after an unrelated deletion', () => {
  const r = rows()
  r.splice(1, 0, { ...p })
  r[3].driver = 3
  r[4].driver = 4
  const saved = {
    ...project(r),
    assembly_configurations: [{ name: 'Setup', material: 'Brass', materials: [], instances: r }],
  }
  const doc = readProject(JSON.stringify(saved))
  assert.deepEqual(doc.instances, r)
  assert.throws(() => removeInstance(doc, 2))
  removeInstance(doc, 1)
  assert.deepEqual(doc.instances, rows())
  assert.deepEqual(doc.assembly_configurations![0].instances, rows())
  same(doc.instances, rows())
})
test('malformed, cyclic and incompatible transfers are rejected', () => {
  for (const bad of [
    { driver: 0 },
    { driver: 3 },
    { driver: 4 },
    { driver: 1 },
    { link_target: 2 },
    { link_source: 1 },
    { link_source: 4 },
    { link_target: 0 },
    { ratio: 0 },
    { ratio: 10001 },
    { ratio: 200 },
  ]) {
    const r = rows()
    Object.assign(r[2], bad)
    assert.throws(() => e.placements(r))
  }
  for (const bad of [
    { driver: 3 },
    { ratio: 0 },
    { link_source: 4 },
    { link_target: 0 },
    { link_source: undefined },
  ]) {
    const r = rows()
    Object.assign(r[2], bad)
    assert.throws(() => readProject(JSON.stringify(project(r))))
  }
  assert.throws(() => e.motionLink(rows(), 3, 1, 1, 1))
  assert.throws(() => e.motionLink(rows(), 2, 2, 2, 3))
})
