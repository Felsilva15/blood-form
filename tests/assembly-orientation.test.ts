import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Instance } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const plate = [feature({ width: 10, length: 6, depth: 2 })]
const turned = { ...origin, x: 10, y: -2, z: 4, angle_x: 90, angle: 90 }
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
function vector(a: ArrayLike<number>, b: ArrayLike<number>) {
  assert.equal(a.length, b.length)
  for (let i = 0; i < a.length; i++) near(a[i], b[i])
}

test('rotation about X then Z turns a plate upright with its body and exported vertices intact', () => {
  const solid = cad.build(plate, [turned])!
  vector(solid.centroid, [11, -2, 4])
  vector(solid.box.min, [10, -7, 1])
  vector(solid.box.max, [12, 3, 7])
  near(solid.volume, 120)
  near(solid.area, 184)
  assert.equal(solid.topology.euler, 2)
  assert.equal(cad.boundary(solid).shells[0].faces.length, 6)
  const stl = cad.stl(solid)
  const data = new DataView(stl.buffer, stl.byteOffset, stl.byteLength)
  const facets = data.getUint32(80, true)
  assert.equal(stl.byteLength, 84 + 50 * facets)
  // The tessellator can also place vertices at face centers.
  for (let i = 0; i < facets; i++)
    for (let j = 0; j < 3; j++) {
      const point = solid.mesh.triVerts[3 * i + j]
      for (let k = 0; k < 3; k++) {
        const actual = data.getFloat32(84 + 50 * i + 12 + j * 12 + 4 * k, true)
        near(actual, Math.fround(solid.mesh.vertProperties[3 * point + k]))
      }
    }
  assert.doesNotMatch(new TextDecoder().decode(cad.step(solid)), /NaN|Infinity/)
})

test('a tilted neutral connector defines both linear travel and the local axis for spin', () => {
  const parent = { ...origin, angle_x: 90, fixed: true, suppressed: true }
  const pin = { ...origin, x: 2, parent: 1, angle_y: 90, mate: 3, spin: 90, travel: 3 }
  const finger = { ...origin, x: 7, parent: 2 }
  const items = [parent, pin, finger]
  const poses = cad.placements(items, true)
  assert.equal(poses.length, 18)
  vector(poses.slice(6, 9), [5, 0, 0])
  vector(poses.slice(12, 15), [5, 0, 7])
  const shape = cad.build(plate, items)!
  vector(shape.centroid, [6, 0, 3.5])
  assert.deepEqual([...new Set(shape.mesh.source)], [1, 2])
  assert.equal(shape.topology.shells, 2)
  const screw = { ...origin, parent: 1, mate: 4, angle_y: 90, spin: 360, spin_max: 720, lead: 6 }
  vector(cad.build(plate, [parent, screw])!.centroid, [7, 0, 0])
  const planar = { ...origin, parent: 1, mate: 5, angle_x: 90, travel: 3, cross_travel: 4, spin: 60 }
  vector(cad.build(plate, [parent, planar])!.centroid, [3, -4, -1])
})

test('3D parent changes and detach keep the full world transform, even at Euler singularities', () => {
  for (const angle_y of [-90, -89.999, 0, 31, 90]) {
    const a = { ...origin, x: 30, z: -20, angle: 18, angle_x: -47, angle_y: 25, suppressed: true }
    const b = { ...origin, x: 4, z: 7, y: 15, angle: -57, angle_x: 30, angle_y: -55, suppressed: true }
    const child = {
      ...origin,
      parent: 1,
      mate: 5,
      x: 1,
      y: 2,
      z: 3,
      angle: 35,
      angle_x: 46,
      angle_y,
      spin: 67,
      travel: -6,
      cross_travel: 8,
    }
    const items = [a, b, child]
    const world = cad.build(plate, items)!
    const next = cad.rebase(items, 2, 2)
    assert.equal(next.mate, 5)
    assert.equal(next.spin, 67)
    const shifted = cad.build(plate, [a, b, next])!
    vector(world.mesh.vertProperties, shifted.mesh.vertProperties)
    const detached = cad.rebase([a, b, next], 2, 0)
    const restored = readProject(JSON.stringify({ ...empty(), features: plate, instances: [detached] }))
    vector(world.mesh.vertProperties, cad.build(plate, restored.instances)!.mesh.vertProperties)
    const upright = { ...child, x: 0, y: 0, z: 0, mate: 0, parent: 0, travel: 0, spin: 0, cross_travel: 0 }
    const copy = cad.rebase([upright], 0, 0)
    vector(cad.build(plate, [upright])!.mesh.vertProperties, cad.build(plate, [copy])!.mesh.vertProperties)
  }
})

test('tilted pattern and mirror children follow the full source basis and retain solid handedness', () => {
  const root = { ...origin, angle_x: 90 }
  const grid = cad.instancePattern([root], { source: 0, count: 2, step_x: 8, step_y: 5, step_z: 2 })
  const gridScene = cad.build(plate, [root, ...grid])!
  vector(gridScene.centroid, [4, -2, 2.5])
  const ring = cad.instancePattern([root], { source: 0, circular: true, count: 4, center_x: -20 })
  const ringScene = cad.build(plate, [root, ...ring])!
  vector(ringScene.centroid, [-20, -1, 0])
  assert.equal(ringScene.topology.shells, 4)
  const fixture = { ...turned, x: 15 }
  const mirrored = { ...origin, parent: 1, mate: 9, mirror_axis: 1, mirror_heading: 1 }
  const pair = cad.build(plate, [fixture, mirrored])!
  vector(pair.centroid, [0, -2, 4])
  near(pair.volume, 240)
  assert.equal(pair.topology.euler, 4)
  const same = cad.build(plate, [fixture, { ...mirrored, mirror_heading: 0 }])!
  vector(same.centroid, [1, -2, 4])
})

test('tilted analytical shafts keep their true centroid, STEP axis and gap witnesses', () => {
  const shaft = [feature({ shape: 1, width: 6, depth: 8 })]
  const tilt = { ...origin, angle_y: 90 }
  const other = { ...tilt, x: 12 }
  const solid = cad.build(shaft, [tilt, other])!
  assert(solid.analytic)
  near(solid.analytic.volume, 144 * Math.PI)
  vector(solid.analytic.centroid, [10, 0, 0])
  const step = new TextDecoder().decode(cad.step(solid))
  assert.match(step, /CYLINDRICAL_SURFACE/)
  assert.equal(step.match(/MANIFOLD_SOLID_BREP\(/g)?.length, 2)
  const gap = cad.clearance(shaft, [tilt, other], 0, 1)
  near(gap.distance, 4)
  near(gap.first.x, 8)
  near(gap.second.x, 12)
  assert.equal(gap.analytic, true)
  near(cad.clearance(plate, [origin, { ...origin, x: 8, angle_y: 90 }], 0, 1).distance, 3)
  const report = cad.interference(plate, [origin, { ...origin, x: 4, angle_y: 90 }])
  assert.equal(report.length, 1)
  near(report[0].volume, 12)
})

test('project data stays sparse, preserving valid rotations and rejecting invalid angles or mixed mirror settings', () => {
  const poses: Instance[] = [origin, turned, { ...origin, angle_x: 13.5, angle_y: -58 }]
  const serialized = JSON.stringify({ ...empty(), features: plate, instances: poses })
  assert.deepEqual(readProject(serialized).instances, poses)
  for (const bad of [{ angle_x: 10001 }, { angle_y: -10001 }, { angle_x: '90' }, { angle_y: null }]) {
    const instances = [{ ...origin, ...bad }]
    assert.throws(() => readProject(JSON.stringify({ ...empty(), features: plate, instances })))
    assert.throws(() => cad.build(plate, instances as Instance[]))
  }
  assert.throws(
    () =>
      cad.build(plate, [
        origin,
        { ...turned, x: 0, y: 0, z: 0, angle: 0, parent: 1, mate: 9, mirror_axis: 1 },
      ]),
    /mirror/i,
  )
  assert.equal(cad.rebase([origin, { ...origin, parent: 1, angle: 540 }], 1, 0).angle, 540)
})

test('a near-vertical X axis retains roll when converted through a tilted reference', () => {
  const base = { ...origin, angle: 21, angle_x: 12, angle_y: 35, suppressed: true }
  for (const angle_y of [89.999999999, -89.999999999, 90, -90]) {
    const source = { x: 3, y: 7, z: 9, angle: 71, angle_x: 19, angle_y }
    const relative = cad.rebase([base, source], 1, 1)
    const before = cad.build(plate, [base, source])!
    const after = cad.build(plate, [base, relative])!
    vector(before.mesh.vertProperties, after.mesh.vertProperties)
  }
})
