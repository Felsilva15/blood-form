import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import * as data from '../src/project.ts'
import { restoreProjects, serializeProjects, session } from '../src/project-session.ts'

const { feature, empty, readProject } = data
const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const pose = { x: 0, y: 0, z: 0, angle: 0 }
const part = {
  name: 'Jaw',
  material: 'Steel' as const,
  extrusion_unit: 'in' as const,
  features: [
    feature({ name: 'Side', sketch: true, width: 20, length: 12 }),
    feature({ name: 'Plate', profile: 1, depth: 5, parameters: 'depth = 5' }),
  ],
}
const pin = {
  name: 'Pin',
  material: 'Brass' as const,
  features: [feature({ shape: 1, width: 4, depth: 12 })],
}
const project = {
  ...empty(),
  name: 'Clamp',
  start_in_assembly: true,
  features: [feature({ name: 'Carrier' })],
  components: [part, pin],
  instances: [
    pose,
    { ...pose, component: 1, y: 14, parent: 1 },
    { ...pose, component: 2, x: 5, parent: 2, suppressed: true },
  ],
}
const read = (doc: unknown) => readProject(JSON.stringify(doc))
const invalid = (doc: unknown) => assert.throws(() => read(doc), /valid BloodForm/)
test('v1 storage and tab reload keep independent component histories, materials and instance links', () => {
  const loaded = read(project)
  assert.deepEqual(loaded, project)
  const tabs = [session(empty()), session(loaded)]
  for (const i of [0, 1])
    assert.deepEqual(restoreProjects(serializeProjects(tabs, i)), {
      projects: tabs,
      current: i,
      damaged: false,
    })
  const carrier = { ...project, features: [], instances: [{ ...pose, component: 2 }] }
  assert.deepEqual(read(carrier), carrier)
  const older = { ...empty(), features: [feature({})], instances: [pose] }
  assert.deepEqual(read(older), older)
  assert(!Object.hasOwn(read(older), 'components'))
  assert(!Object.hasOwn(read(older).instances[0], 'component'))
  const explicit = { ...older, instances: [{ ...pose, component: 0 }] }
  assert.deepEqual(read(explicit), explicit)
})
test('snapshots detach nested paths, remain immutable and refuse nested assemblies', () => {
  const outline = feature({
    sketch: true,
    shape: 4,
    path: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 5 },
    ],
  })
  const doc = { ...empty(), name: 'Ramp', features: [outline, feature({ profile: 1 })] }
  const source = data.componentPart(doc)
  outline.path[0].x = 9
  doc.features[1].depth = 100
  assert.equal(source.features[0].path[0].x, 0)
  assert.equal(source.features[1].depth, 8)
  assert.throws(() => {
    source.features[0].path[0].x = 3
  }, TypeError)
  assert.throws(() => {
    read(project).components![1].features.pop()
  }, TypeError)
  assert.throws(() => data.componentPart({ ...doc, instances: [pose] }))
  assert.throws(() => data.componentPart({ ...doc, components: [part] }))
  assert.throws(() => data.componentPart(empty()))
})
test('component references are integer part IDs within the same project, including suppressed instances', () => {
  for (const component of [-1, 0.2, 3, 99, null, '1', false, {}, []]) {
    for (const suppressed of [false, true])
      invalid({ ...project, instances: [{ ...pose, component, suppressed }] })
  }
  invalid({ ...empty(), instances: [{ ...pose, component: 1, suppressed: true }] })
  const limit = { ...empty(), components: Array(32).fill(pin), instances: [{ ...pose, component: 32 }] }
  assert.deepEqual(read(limit), limit)
  invalid({ ...limit, components: Array(33).fill(pin) })
})
test('every stored component is a valid independent history even when unused', () => {
  for (const components of [null, {}, false, 'parts', [null], [{}]]) invalid({ ...empty(), components })
  for (const value of [
    { ...part, name: '' },
    { ...part, material: 'Nickel' },
    { ...part, extrusion_unit: 'px' },
    { ...part, features: [] },
    { ...part, features: Array(129).fill(pin.features[0]) },
    { ...part, instances: [] },
    { ...part, components: [] },
    { ...part, instances: [pose] },
    { ...part, components: [pin] },
    { ...part, features: [feature({ profile: 1 })] },
    { ...part, features: [feature({ reference: 1, hidden: true })] },
    { ...part, features: [feature({ reference_b: 1 })] },
    { ...part, features: [feature({ reference_c: 1 })] },
    { ...part, features: [feature({ pattern_guide: 1 })] },
    { ...part, features: [feature({ dress: 1, extra_edges: [{ reference: 1, edge: 1 }] })] },
    { ...part, features: [{ ...pin.features[0], depth: null }] },
  ])
    invalid({ ...project, instances: [], components: [value] })
  assert.throws(() => readProject(JSON.stringify(project) + ' '.repeat(1_000_000)), /valid BloodForm/)
})
test('component identity survives detaching, reparenting and both placement pattern types', () => {
  const placements = [pose, { ...pose, x: 20, parent: 1, component: 2, angle_x: 20, angle_y: 15 }]
  const detached = cad.rebase(placements, 1, 0)
  assert.equal(detached.component, 2)
  assert.equal(cad.rebase([pose, detached], 1, 1).component, 2)
  assert(!Object.hasOwn(cad.rebase([pose], 0, 0), 'component'))
  for (const settings of [
    { source: 1, count: 3, step_y: 20 },
    { source: 1, count: 4, circular: true, center_x: -30 },
  ]) {
    const copies = cad.instancePattern(placements, settings)
    assert(copies.every((p) => p.component === 2 && p.parent === 2))
    assert.equal(read({ ...project, instances: [...placements, ...copies] }).instances.at(-1)?.component, 2)
  }
  assert(!Object.hasOwn(cad.instancePattern([pose], { source: 0, count: 2, step_x: 20 })[0], 'component'))
})
