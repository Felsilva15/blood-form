import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Instance } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const o = { x: 0, y: 0, z: 0, angle: 0 }
const root = { ...o, fixed: true }
const block = feature({ width: 5, length: 3, depth: 2 })
const options = { anchor: 0, index: 1, mate: 1 }
function same(a: ArrayLike<number>, b: ArrayLike<number>) {
  assert.equal(a.length, b.length)
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-7, a[i] + ' differs from ' + b[i])
}

test('all six as-built joints follow the independent pivot axes for travel and spin', () => {
  const start = [root, { ...o, y: 10 }]
  const original = structuredClone(start)
  // Rotate the connector about Y so its XYZ directions are -Z, Y and X.
  for (let mate = 1; mate <= 6; mate++) {
    const rows = cad.asBuilt(start, { ...options, mate, space: 2, joint_ry: 90 })
    same(cad.placements(rows, true), cad.placements(start, true))
    assert.deepEqual(start, original)
    const r = rows[1]
    if (mate !== 2) r.spin = 90
    if ([2, 3, 5, 6].includes(mate)) r.travel = 3
    if (mate === 4) r.lead = -8
    if (mate === 5) r.cross_travel = 4
    const xyz = [
      [0, 0, 10],
      [3, 10, 0],
      [3, 0, 10],
      [-2, 0, 10],
      [0, 4, 7],
      [0, 0, 7],
    ][mate - 1]
    same(cad.placements(rows, true).slice(-6), [...xyz, 0, mate === 2 ? 0 : 90, 0])
  }
})

test('reparenting and releasing a driven, nested occurrence preserve all leaf geometry', () => {
  const nested = {
    name: 'Bracket',
    material: 'Steel' as const,
    features: [block],
    components: [],
    instances: [root, { ...o, x: 8, parent: 1, mate: 15 }],
  }
  const rows = [
    { ...root, x: 20, angle: 33, angle_x: 24 },
    { ...o, x: -30, angle: -24, angle_y: 90 },
    { ...o, z: 7, angle: 87, angle_y: -90, angle_x: 22, component: 1 },
    { ...o, x: 11, parent: 3, mate: 15 },
  ]
  const build = (items: Instance[]) => cad.build([block], items, [nested])!
  const initial = build(rows)
  for (const mate of [1, 2, 3, 4, 5, 6]) {
    const pose = cad.asBuilt(rows, {
      anchor: 0,
      index: 2,
      mate,
      space: 1,
      joint_x: 3,
      joint_y: 9,
      joint_rx: 17,
      joint_ry: 26,
      joint_rz: -38,
    })
    same(build(pose).mesh.vertProperties, initial.mesh.vertProperties)
    if (mate !== 2) pose[2].spin = -117
    if ([2, 3, 5, 6].includes(mate)) pose[2].travel = 8
    if (mate === 5) pose[2].cross_travel = -2
    if (mate === 4) pose[2].lead = 6
    const moved = build(pose)
    const doc = readProject(
      JSON.stringify({ ...empty(), features: [block], components: [nested], instances: pose }),
    )
    Object.assign(doc.instances[2], cad.rebase(doc.instances, 2, 2))
    same(build(doc.instances).mesh.vertProperties, moved.mesh.vertProperties)
    const copy = cad.rebase(doc.instances, 2, 0)
    assert.equal(copy.component, 1)
    assert.equal(copy.joint_rx, undefined)
    doc.instances[2] = copy
    const free = build(doc.instances)
    same(free.mesh.vertProperties, moved.mesh.vertProperties)
    assert.equal(free.topology.shells, 5)
    assert.ok(cad.stl(moved).length > 84)
    assert.equal(new TextDecoder().decode(cad.step(moved)).match(/MANIFOLD_SOLID_BREP\(/g)?.length, 5)
  }
})

test('Reach point projects a linked screw advance onto the actual off-center axis', () => {
  const rows = cad.asBuilt(
    [root, { ...o, parent: 1, mate: 1, spin_min: -1080, spin_max: 1080 }, { ...o, y: 12 }],
    { anchor: 0, index: 2, mate: 4, space: 2, joint_ry: 90 },
  )
  Object.assign(rows[2], {
    lead: 6,
    spin_min: -1080,
    spin_max: 1080,
    driver: 2,
    link_source: 1,
    link_target: 1,
    ratio: -1,
  })
  const result = cad.reachPoint(rows, 2, o, { x: 6, y: 12, z: 0 })
  assert.equal(result.changes.length, 1)
  assert.equal(result.changes[0].index, 1)
  same([result.changes[0].value], [-360])
  rows[1].spin = result.changes[0].value
  same(cad.placements(rows).slice(-4, -1), [6, 12, 0])
})

test('the offset connector drives passive links and cam followers about its own axis', () => {
  for (const spin of [0, 45, 90, 120]) {
    const drive = { ...o, x: 9, parent: 1, mate: 1, joint_x: -9, spin }
    const coupler = {
      ...o,
      parent: 2,
      mate: 10,
      crank_radius: 12,
      coupler_length: 45,
      rocker_length: 27,
      pivot_x: 48,
      pivot_y: 0,
      branch: 1,
    }
    const loop = cad.placements([root, drive, coupler, { ...o, parent: 3, mate: 11 }])
    const theta = (spin * Math.PI) / 180
    same(loop.slice(8, 11), [12 * Math.cos(theta), 12 * Math.sin(theta), 0])
    same(loop.slice(12, 15), [48, 0, 0])
    const follower = { ...o, parent: 2, mate: 14, cam_base: 14, cam_nose: 14, cam_lift: 16, roller_radius: 5 }
    same(
      cad.placements([root, drive, follower]).slice(-4),
      cad.placements([root, { ...drive, x: 0, joint_x: 0 }, follower]).slice(-4),
    )
  }
})

test('a rigid tip follows a moving anchor and an eccentric sweep includes the obstacle', () => {
  const rows = cad.asBuilt([root, { ...o, x: 12 }, { ...o, y: 12, fixed: true }], {
    ...options,
    joint_x: -12,
  })
  Object.assign(rows[1], { spin_min: 0, spin_max: 180 })
  const sweep = cad.jointSweep({ features: [block], instances: rows }, 1, 0, 3)
  assert.deepEqual(
    sweep.rows.map((r) => r.pairs),
    [0, 1, 0],
  )
  rows[1].spin = 90
  rows.push({ ...o, parent: 2, mate: 15, x: 6 })
  rows[0].angle = 90
  rows[0].suppressed = true
  same(cad.placements(rows).slice(-4, -1), [-18, 0, 0])
})

test('reject non-free members, malformed connectors, bad anchors and dependent pose changes atomically', () => {
  const rows = [
    { ...root, x: 3 },
    { ...o, x: 7 },
  ]
  const saved = structuredClone(rows)
  for (const extra of [{ fixed: true }, { suppressed: true }, { parent: 1 }, { parent: 1, mate: 1 }]) {
    assert.throws(() => cad.asBuilt([rows[0], { ...rows[1], ...extra }], options))
  }
  for (const change of [
    { index: 0 },
    { index: 2 },
    { index: 1.25 },
    { anchor: 1 },
    { space: 3 },
    { mate: 0 },
    { mate: 7 },
    { joint_z: 10001 },
    { joint_ry: Infinity },
  ])
    assert.throws(() => cad.asBuilt(rows, { ...options, ...change }))
  assert.throws(
    () => cad.asBuilt([...rows, { ...o, parent: 2, mate: 9, mirror_axis: 1 }], options),
    /dependent/,
  )
  for (const wrong of [
    { joint_y: 4 },
    { joint_y: 4, parent: 1, mate: 15 },
    { parent: 1, mate: 1, joint_rz: 10001 },
  ]) {
    const instances = [root, { ...o, ...wrong }]
    assert.throws(() => readProject(JSON.stringify({ ...empty(), features: [block], instances })))
    assert.throws(() => cad.placements(instances))
  }
  assert.deepEqual(rows, saved)
})
