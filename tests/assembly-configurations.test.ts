import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'
import { restoreProjects, serializeProjects, session } from '../src/project-session.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const anchor = { ...origin, angle_x: 90, fixed: true }
const pin = { ...origin, component: 1, parent: 1, mate: 1, x: -10, spin: 30, spin_min: 0 }
const gear = { ...origin, component: 1, parent: 1, mate: 7, x: 10, driver: 2, ratio: -2 }
const saved = { name: 'Angle', material: 'Steel', materials: ['Brass'], instances: [anchor, pin, gear] }
const rig = {
  ...empty(),
  name: 'Fixture',
  features: [feature({})],
  components: [{ name: 'Shaft', material: 'Graphite', features: [feature({ shape: 1, width: 5 })] }],
  instances: [anchor, { ...pin, spin: 0 }, { ...gear, suppressed: true }, { ...origin, y: 35 }],
  assembly_configurations: [saved],
}
const parse = (doc: unknown) => readProject(JSON.stringify(doc))

test('v1 preserves assembly configurations and linked world poses across inactive tab reloads', () => {
  const doc = parse(rig)
  assert.deepEqual(doc.assembly_configurations, [saved])
  assert(!Object.hasOwn(parse(empty()), 'assembly_configurations'))
  assert(!Object.hasOwn(parse({ ...rig, assembly_configurations: [] }), 'assembly_configurations'))
  const restored = restoreProjects(serializeProjects([session(doc, true), session(empty())], 1))
  assert(!restored.damaged)
  assert.equal(restored.current, 1)
  assert(restored.projects[0].assembly)
  const copy = restored.projects[0].doc
  assert.deepEqual(copy.assembly_configurations, [saved])
  assert.deepEqual(
    cad.placements(copy.assembly_configurations![0].instances, true),
    cad.placements(saved.instances, true),
  )
  assert.equal(copy.components![0].material, 'Graphite')
  assert.equal(copy.instances[1].spin, 0)
})

test('assembly configuration reader rejects invalid names, materials, sources, links and malformed poses', () => {
  const invalid = (value: unknown) =>
    assert.throws(() => parse({ ...rig, assembly_configurations: value }), /valid BloodForm/)
  for (const bad of [
    null,
    {},
    [null],
    [saved, { ...saved, name: 'ANGLE' }],
    [{ ...saved, name: ' ' }],
    [{ ...saved, name: 'A'.repeat(65) }],
    Array.from({ length: 33 }, (_, i) => ({ ...saved, name: 'Config ' + i })),
    [{ ...saved, material: 'Mystery' }],
    [{ ...saved, materials: ['Steel', 'Steel'] }],
    [{ ...saved, materials: ['Unknown'] }],
    [{ ...saved, materials: [] }],
    [{ ...saved, instances: [] }],
    [{ ...saved, instances: Array(5).fill(origin) }],
    [{ ...saved, features: [] }],
  ])
    invalid(bad)
  for (const patch of [
    { component: 2, suppressed: true },
    { parent: 3 },
    { parent: 1, fixed: true },
    { mate: 10 },
    { angle_y: 1e9 },
    { suppressed: 1 },
    { driver: 3 },
    { driver: -1 },
    { x: 'bad' },
    { name: 'Injected' },
    { mirror_axis: 1 },
  ])
    invalid([{ ...saved, instances: [anchor, pin, { ...gear, ...patch }] }])
})

test('deletion remaps saved parent and gear links and rejects deleting an archived anchor', async () => {
  const { removeInstance } = await import('../src/project.ts')
  const archived = [origin, anchor, { ...pin, parent: 2 }, { ...gear, parent: 2, driver: 3 }]
  const doc = parse({
    ...rig,
    instances: [origin, anchor, { ...origin, component: 1 }, { ...origin, component: 1 }],
    assembly_configurations: [{ ...saved, instances: archived }],
  })
  removeInstance(doc, 0)
  assert.deepEqual(parse(doc).assembly_configurations, [saved])
  const before = JSON.stringify(doc)
  assert.throws(() => removeInstance(doc, 1), /Angle/)
  assert.equal(JSON.stringify(doc), before)
  removeInstance(doc, 2)
  removeInstance(doc, 1)
  removeInstance(doc, 0)
  assert(!Object.hasOwn(doc, 'assembly_configurations'))
})
