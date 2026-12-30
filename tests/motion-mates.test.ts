import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, type Instance, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ width: 10, length: 6, depth: 4 })
const root = { x: 100, y: 10, z: 2, angle: 90, fixed: true, suppressed: true }
const child = { x: 20, y: 0, z: 3, angle: 0, parent: 1 }
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
function vector(a: number[], b: number[]) {
  assert.equal(a.length, b.length)
  for (let i = 0; i < a.length; ++i) near(a[i], b[i])
}

test('a revolute origin turns the child and its downstream slider through a suppressed parent', () => {
  const items = [
    root,
    { ...child, mate: 1, spin: 90, spin_min: -10, spin_max: 90, suppressed: true },
    { ...child, parent: 2, mate: 2, travel: -7, travel_min: -7, travel_max: 5 },
  ]
  // The revolute joint is at (100,30,5) with a world rotation of 180 degrees.
  // The slider advances along Z without rotating the local X offset again.
  const solid = cad.build([block], items)!
  vector(solid.box.min, [75, 27, 1])
  vector(solid.box.max, [85, 33, 5])
  vector(solid.centroid, [80, 30, 3])
  near(solid.volume, 240)
  assert.ok(solid.mesh.source.every((i) => i === 2))
  assert.equal(solid.topology.euler, 2)
  const position = cad.rebase(items, 2, 0)
  vector([position.x, position.y, position.z, position.angle], [80, 30, 1, 180])
})

test('a cylindrical mate has independent rotation and travel, while signed screw lead couples them', () => {
  const joint = { ...child, mate: 3, spin: -90, travel: 8 }
  const screw = { ...child, mate: 4, spin: 720, spin_max: 720, lead: -4 }
  const poses = [root, joint, screw]
  const solid = cad.build([block], poses)!
  vector(solid.box.min, [95, 25, -3])
  vector(solid.box.max, [105, 35, 17])
  vector(solid.centroid, [100, 30, 7])
  near(solid.volume, 480)
  assert.equal(solid.topology.shells, 2)
  assert.equal(solid.topology.euler, 4)
  const step = new TextDecoder().decode(cad.step(solid))
  assert.equal(step.match(/MANIFOLD_SOLID_BREP\(/g)?.length, 2)
  assert.doesNotMatch(step, /NaN|Infinity/)
})

test('unsupported freedoms, missing parents, reversed ranges, zero lead and excess motion fail closed', () => {
  for (const patch of [
    { mate: 9 },
    { mate: 1, parent: 0 },
    { spin: 5 },
    { mate: 1, travel: 1 },
    { mate: 2, spin: 10 },
    { mate: 1, spin_min: 60, spin_max: 30 },
    { mate: 3, travel_min: 1, travel_max: 1, travel: 1 },
    { mate: 3, spin_max: 30, spin: 31 },
    { mate: 2, travel_min: -3, travel: -4 },
    { mate: 4, lead: 0 },
    { mate: 4, travel: 1 },
    { mate: 4, lead: 10000, spin: 720, spin_max: 720 },
  ]) {
    const items = [root, { ...child, ...patch }]
    assert.throws(() => cad.build([block], items), /mate|limit|10,000/i, JSON.stringify(patch))
    assert.throws(() => cad.rebase(items, 1, 0))
  }
  near(cad.build([block], [root, child])!.volume, 240)
})

test('project round trips keep motion parameters and legacy mates sparse', () => {
  const instances: Instance[] = [
    root,
    child,
    { ...child, mate: 3, travel: 3, spin: -15, spin_min: -20, spin_max: 30, travel_min: -4, travel_max: 4 },
    { ...child, mate: 4, spin: 30, lead: -3 },
    { ...child, mate: 5, cross_travel: -10, cross_min: -20, cross_max: 0 },
    { ...child, mate: 6, travel: 11, spin: 30 },
  ]
  const project = { ...empty(), features: [block], instances }
  assert.deepEqual(readProject(JSON.stringify(project)).instances, instances)
  for (const patch of [
    { spin: '12' },
    { mate: 1.25 },
    { mate: -1 },
    { mate: 9 },
    { travel: null },
    { lead: [] },
    { driver: 2 },
    { driver: 0.5 },
    { ratio: '2' },
  ]) {
    assert.throws(() =>
      readProject(JSON.stringify({ ...project, instances: [root, { ...child, ...patch }] })),
    )
  }
})

test('switching parent preserves the drive and limits, changing kind bakes its current position', () => {
  const datum = { x: 7, y: 5, z: -1, angle: -90, suppressed: true }
  const driven = { ...child, mate: 4, spin: 450, lead: 8, spin_max: 720 }
  const items = [root, datum, driven]
  const joint = cad.rebase(items, 2, 2)
  const { x, y, z, angle, ...settings } = joint
  vector([x, y, z, angle], [-25, 93, 6, 180])
  assert.deepEqual(settings, { parent: 2, mate: 4, spin: 450, lead: 8, spin_max: 720 })
  const slider = cad.rebase([root, datum, joint], 2, 2, 2)
  const after = cad.build([block], [root, datum, slider])!
  vector(after.centroid, [100, 30, 17])
  vector(after.box.min, cad.build([block], items)!.box.min)
  const detached = cad.rebase([root, datum, slider], 2, 0)
  vector([detached.x, detached.y, detached.z, detached.angle], [100, 30, 15, 540])
})

test('planar travel follows the neutral X and Y directions while pin-slot motion follows only X', () => {
  const plane = {
    ...child,
    angle: 90,
    mate: 5,
    spin: 90,
    travel: 10,
    cross_travel: 5,
    cross_min: 0,
    cross_max: 5,
  }
  const pin = { ...child, parent: 2, angle: 90, mate: 6, spin: 90, travel: -7, travel_min: -7 }
  const panel = cad.build([block], [root, plane])!
  vector(panel.box.min, [87, 20, 5])
  vector(panel.box.max, [93, 30, 9])
  const chain = [root, { ...plane, suppressed: true }, pin]
  const solid = cad.build([block], chain)!
  vector(solid.centroid, [83, 5, 10])
  vector(solid.box.min, [80, 0, 8])
  vector(solid.box.max, [86, 10, 12])
  const shifted = cad.rebase(chain, 2, 1)
  const attached = cad.build([block], [...chain.slice(0, 2), shifted])!
  vector(attached.centroid, solid.centroid)
  vector(attached.box.min, solid.box.min)
  const free = cad.rebase(chain, 2, 0)
  vector([free.x, free.y, free.z, free.angle], [83, 5, 8, 450])
  const switched = cad.rebase(chain, 1, 1, 1)
  const next = cad.build([block], [root, switched])!
  vector(next.centroid, panel.centroid)
  vector(next.box.min, panel.box.min)
})

test('motion type and range mismatches are rejected even through an inactive datum', () => {
  for (const patch of [
    { mate: 7 },
    { mate: 5, cross_travel: 1, cross_min: 2 },
    { mate: 5, cross_min: -1, cross_max: -1 },
    { mate: 5, travel_max: 1, travel: 2 },
    { mate: 6, spin: 181 },
    { mate: 6, travel: -101 },
    { mate: 6, cross_travel: 3 },
    { mate: 2, cross_travel: 1 },
  ]) {
    assert.throws(() => cad.build([block], [root, { ...child, ...patch, suppressed: true }]), /mate|limit/i)
  }
})

test('a signed gear train and a rack follow a suppressed revolute joint in a rotating frame', () => {
  const driver = { ...child, mate: 1, spin: 90, suppressed: true }
  const gear = { ...child, x: 30, mate: 7, driver: 2, ratio: -2, suppressed: true }
  const second = { ...child, x: 40, mate: 7, driver: 3, ratio: -0.5, suppressed: true }
  const rack = { ...child, x: 50, angle: 90, mate: 8, driver: 4, lead: 40 }
  const chain = [root, driver, gear, second, rack]
  const project = readProject(JSON.stringify({ ...empty(), features: [block], instances: chain }))
  assert.deepEqual(project.instances, chain)
  // One quarter turn gives -180 degrees at the first gear, 90 at the next.
  // A 40 mm rack advances 10 mm along its neutral X, here world minus X.
  near(cad.rebase(chain, 2, 0).angle, -90)
  near(cad.rebase(chain, 3, 0).angle, 180)
  const solid = cad.build([block], chain)!
  vector(solid.centroid, [90, 60, 7])
  vector(solid.box.min, [85, 57, 5])
  near(solid.volume, 240)
  driver.spin = -45
  vector(cad.build([block], chain)!.centroid, [105, 60, 7])
  rack.lead = -40
  vector(cad.build([block], chain)!.centroid, [95, 60, 7])
  const pose = cad.rebase(chain, 4, 0)
  vector([pose.x, pose.y, pose.z, pose.angle], [95, 60, 5, 180])
})

test('linking a gear or switching its driver captures the current phase without a jump', () => {
  const first = { ...child, mate: 1, spin: 35, suppressed: true }
  const other = { ...child, mate: 1, spin: -20, suppressed: true }
  const joint = cad.rebase([root, first, other, child], 3, 1, 7)
  assert.equal(joint.driver, 2)
  near(joint.drive_zero!, 35)
  first.spin = 80
  const items = [root, first, other, { ...joint, ratio: -2 }]
  near(cad.rebase(items, 3, 0).angle, 0)
  const next = cad.rebase(items, 3, 1, 7, 3)
  assert.equal(next.driver, 3)
  near(next.drive_zero!, -20)
  near(next.ratio!, -2)
  const attached = [root, first, other, next]
  near(cad.rebase(attached, 3, 0).angle, 0)
  other.spin = -5
  near(cad.rebase(attached, 3, 0).angle, -30)
})

test('couplings reject cycles, wrong sources, incompatible frames and drive overruns', () => {
  const driver = { ...child, mate: 1, spin: 90 }
  const gear = { ...child, mate: 7, driver: 2, ratio: -1 }
  const rack = { ...child, mate: 8, driver: 2, lead: -20 }
  for (const item of [
    { ...gear, driver: 0 },
    { ...gear, driver: 1 },
    { ...gear, driver: 3 },
    { ...gear, parent: 2 },
    { ...gear, ratio: 0 },
    { ...gear, spin: -90 },
    { ...gear, spin_min: -89 },
    { ...gear, ratio: 10000 },
    { ...rack, lead: 0 },
    { ...rack, travel: 2 },
    { ...rack, travel_min: -4 },
    { ...driver, driver: 2 },
  ])
    assert.throws(() => cad.build([block], [root, driver, item]), /mate|drive|limit|10,000/i)
  assert.throws(() => cad.build([block], [root, { ...driver, mate: 2, spin: 0 }, gear]), /mate|driver/i)
  assert.throws(() => cad.rebase([root, child], 1, 1, 7), /mate|driver/i)
  assert.throws(() => cad.rebase([root, driver, gear], 2, 1, 7, 3), /mate|driver/i)
})
