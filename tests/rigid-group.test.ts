import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeInstance, type Instance } from '../src/project.ts'
import { restoreProjects, serializeProjects, session } from '../src/project-session.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const o = { x: 0, y: 0, z: 0, angle: 0 }
const block = feature({ width: 6, length: 5, depth: 2 })
const read = (doc: unknown) => readProject(JSON.stringify(doc))
const near = (a: number, b: number, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
function vector(a: ArrayLike<number>, b: ArrayLike<number>) {
  assert.equal(a.length, b.length)
  for (let i = 0; i < a.length; i++) near(a[i], b[i])
}

test('rigid members snap to no new position, follow a rack, then release at the solved pose', () => {
  const items: Instance[] = [
    { ...o, fixed: true },
    { ...o, parent: 1, mate: 1, spin: 60 },
    { ...o, parent: 1, mate: 8, driver: 2, lead: 36, angle: 90, x: 3 },
    { ...o, x: -4, y: 13, z: 5, angle: 25, component: 1 },
    { ...o, x: 11, y: 1, z: 3 },
    { ...o, x: 2, parent: 4, mate: 2, travel: 4 },
    { ...o, parent: 3, x: 45 },
  ]
  const initial = structuredClone(items)
  const grouped = cad.rigidGroup(items, 2, [4, 3])
  assert.deepEqual(items, initial)
  assert.deepEqual(grouped.slice(0, 3), items.slice(0, 3))
  assert.deepEqual(grouped.slice(5), items.slice(5))
  assert.equal(grouped[3].mate, 15)
  assert.equal(grouped[3].parent, 3)
  assert.equal(grouped[3].component, 1)
  vector(cad.placements(grouped, true), cad.placements(items, true))
  grouped[1].spin = -40
  const moved = cad.placements(grouped)
  near(moved[3 * 4], -4)
  near(moved[3 * 4 + 1], 3)
  near(moved[4 * 4 + 1], -9)
  near(moved[5 * 4 + 1], 3 + 2 * Math.sin((25 * Math.PI) / 180))
  const released = cad.rigidGroup(grouped, 2, [3], true)
  vector(cad.placements(released), moved)
  assert.equal(released[3].parent, undefined)
  assert.equal(released[3].component, 1)
  assert.equal(released[4].mate, 15)
  assert.deepEqual(released.slice(5), items.slice(5))
  released[1].spin = 0
  near(cad.placements(released)[3 * 4 + 1], 3)
  near(cad.placements(released)[4 * 4 + 1], -5)
  assert.throws(() => cad.rigidGroup(grouped, 2, [6], true), /only members/)
  assert.throws(() => cad.rigidGroup(grouped, 0, [3], true), /only members/)
  assert.throws(() => cad.rigidGroup(grouped, 0, [2]), /free/)
})

test('tilted nested groups retain the complete mesh across both pitch singularities and STEP export', () => {
  const nested = {
    name: 'Guide',
    material: 'Steel',
    features: [block],
    components: [],
    instances: [
      { ...o, fixed: true },
      { ...o, parent: 1, mate: 15, x: 18 },
    ],
  }
  for (const angle_y of [-90, -89.999, 0, 43, 90]) {
    const source = read({
      ...empty(),
      features: [block],
      components: [nested],
      instances: [
        { ...o, fixed: true, angle_y, angle_x: 26, angle: 12 },
        { ...o, x: 47, z: 9, angle_y: -angle_y, angle: 45, angle_x: 23, component: 1 },
        { ...o, x: 58, z: 20, angle_y, angle: 39, angle_x: -47 },
      ],
    })
    const build = (rows: Instance[]) => cad.build(source.features, rows, source.components)!
    const original = build(source.instances)
    const outer = cad.rigidGroup(source.instances, 0, [1])
    const inner = cad.rigidGroup(outer, 1, [2])
    const doc = read({ ...source, instances: inner })
    const active = build(doc.instances)
    vector(active.mesh.vertProperties, original.mesh.vertProperties)
    near(active.volume, 240)
    assert.equal(active.topology.shells, 4)
    const released = cad.rigidGroup(doc.instances, 0, [1], true)
    vector(build(released).mesh.vertProperties, original.mesh.vertProperties)
    assert.equal(released[2].parent, 2)
    assert.equal(released[2].mate, 15)
    assert.doesNotMatch(new TextDecoder().decode(cad.step(active)), /NaN|Infinity/)
    assert.ok(cad.stl(active).length > 84)
  }
})

test('groups survive configurations, inactive tab restore, renumbering and source removal checks', () => {
  const items = [o, { ...o, fixed: true }, { ...o, y: 5 }, { ...o, x: 13 }]
  const instances = cad.rigidGroup(items, 1, [2, 3])
  instances[2].suppressed = true
  const config = { name: 'Grouped', material: 'Steel', materials: [], instances }
  const doc = read({ ...empty(), features: [block], instances, assembly_configurations: [config] })
  const state = restoreProjects(serializeProjects([session(doc, true), session(empty())], 1))
  assert.equal(state.damaged, false)
  const restored = state.projects[0].doc
  assert.deepEqual(restored.instances, instances)
  assert.throws(() => removeInstance(restored, 1), /dependent/)
  removeInstance(restored, 0)
  assert.equal(restored.instances[1].parent, 1)
  assert.equal(restored.assembly_configurations![0].instances[2].parent, 1)
  restored.instances = cad.rigidGroup(restored.instances, 0, [1, 2], true)
  assert.equal(restored.instances[1].suppressed, true)
  assert.throws(() => removeInstance(restored, 0), /configuration/)
})

test('assembly reach and joint sweep operate through passive rigid members only', () => {
  const d = cad.rigidGroup(
    [
      { ...o, fixed: true },
      { ...o, parent: 1, mate: 1, z: 4 },
      { ...o, x: 10, z: 4 },
    ],
    1,
    [2],
  )
  const target = { x: 0, y: 10, z: 4 }
  const solved = cad.reachPoint(d, 2, { x: 0, y: 0, z: 0 }, target)
  assert.equal(solved.changes.length, 1)
  assert.equal(solved.changes[0].index, 1)
  near(solved.changes[0].value, 90, 1e-5)
  const doc = { features: [block], instances: d }
  assert.equal(cad.jointSweep(doc, 1, 0, 5).rows.length, 5)
  assert.throws(() => cad.jointSweep(doc, 2, 0, 5), /active motion mate/)
  assert.throws(() => cad.rebase(d, 2, 1, 1))
  const detached = cad.rebase(d, 2, 0)
  assert.equal(detached.parent, 0)
  assert.equal(detached.mate, undefined)
})

test('invalid selections, mixed motion, hidden groups and out-of-range placements fail atomically', () => {
  const rows: Instance[] = [
    { ...o, x: 12, fixed: true },
    { ...o, x: 24 },
    { ...o, x: 40 },
  ]
  const before = structuredClone(rows)
  for (const bad of [[], [0], [2, 2], [3], [-1], [1.5], [NaN]])
    assert.throws(() => cad.rigidGroup(rows, 0, bad))
  for (const index of [-1, 1, 2, 1.1, NaN]) assert.throws(() => cad.rigidGroup(rows, index, [1]))
  for (const extra of [{ fixed: true }, { suppressed: true }, { parent: 1 }, { parent: 1, mate: 1 }]) {
    assert.throws(() => cad.rigidGroup([rows[0], rows[1], { ...rows[2], ...extra }], 0, [1, 2]), /free/)
  }
  assert.throws(() =>
    cad.rigidGroup(
      [
        { ...o, x: 9000 },
        { ...o, x: -9000 },
      ],
      0,
      [1],
    ),
  )
  const mirrored = [...rows, { ...o, parent: 2, mate: 9, mirror_axis: 1 }]
  assert.throws(() => cad.rigidGroup(mirrored, 0, [1, 2]), /dependent/)
  for (const extra of [
    { parent: 0 },
    { fixed: true },
    { spin: 4 },
    { driver: 1 },
    { lead: 3 },
    { cross_travel: 3 },
    { mirror_axis: 1 },
  ]) {
    const instances = [o, { ...o, parent: 1, mate: 15, ...extra }]
    assert.throws(() => read({ ...empty(), features: [block], instances }))
    assert.throws(() => cad.placements(instances))
  }
  assert.deepEqual(rows, before)
})
