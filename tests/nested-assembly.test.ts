import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import * as files from '../src/project.ts'
import { restoreProjects, serializeProjects, session } from '../src/project-session.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const { empty, feature } = files
const pose = { x: 0, y: 0, z: 0, angle: 0 }
const brass = {
  name: 'Pin',
  material: 'Brass' as const,
  features: [feature({ shape: 1, width: 4, depth: 6 })],
}
const stop = {
  name: 'Stop',
  material: 'Steel' as const,
  features: [feature({ width: 2, length: 4, depth: 3 })],
}
const arm = {
  ...stop,
  name: 'Arm',
  components: [brass],
  instances: [
    { ...pose, suppressed: true },
    { ...pose, parent: 1, mate: 1, spin: 90 },
    { ...pose, parent: 2, x: 10, component: 1 },
  ],
}
const mount = {
  ...arm,
  name: 'Swivel',
  features: [],
  components: [arm],
  instances: [{ ...pose, component: 1, y: 4 }],
}
const project = {
  ...empty(),
  start_in_assembly: true,
  components: [mount],
  instances: [
    { ...pose, component: 1, angle_x: 90 },
    { ...pose, component: 1, parent: 1, x: 40 },
  ],
}
const read = (doc: unknown) => files.readProject(JSON.stringify(doc))
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
const text = (value: Uint8Array) => new TextDecoder().decode(value)
test('rigid subassemblies round-trip through v1, a source tab and session restore with scoped links', () => {
  const opened = read(project)
  assert.deepEqual(opened, project)
  const copied = files.assemblyComponent({ ...empty(), ...structuredClone(mount) })
  assert.deepEqual(copied, mount)
  assert.ok(Object.isFrozen(copied.components![0].instances![1]))
  assert.throws(() => files.componentPart({ ...empty(), ...mount }))
  const tabs = [session(empty()), session(opened)]
  assert.deepEqual(restoreProjects(serializeProjects(tabs, 1)), {
    projects: tabs,
    current: 1,
    damaged: false,
  })
})
test('composed pin center survives tilting an edited subassembly, reuse and exploded preview', () => {
  const { features, instances, components } = structuredClone(project)
  const part = cad.build(features, instances, components)!
  assert.equal(part.topology.shells, 4)
  assert.deepEqual([...new Set(part.mesh.source)], [0, 1])
  near(part.analytic!.volume, 2 * (24 + 24 * Math.PI))
  near(part.analytic!.centroid[0], 20)
  near(part.analytic!.centroid[1], -(1.5 + 3 * Math.PI) / (1 + Math.PI))
  near(part.analytic!.centroid[2], 4 + (10 * Math.PI) / (1 + Math.PI))
  near(part.weighed!.mass, (48 * (7.85 + 8.5 * Math.PI)) / 1000)
  near(part.weighed!.center[2], 4 + (85 * Math.PI) / (7.85 + 8.5 * Math.PI))
  const spread = cad.exploded(features, instances, 1, 20, components)!
  near(spread.box.max[0], 52)
  near(spread.analytic!.volume, part.analytic!.volume)
  const step = text(cad.step(part))
  assert.equal(step.match(/MANIFOLD_SOLID_BREP\(/g)?.length, 4)
  assert.ok(step.includes('CYLINDRICAL_SURFACE'))
  assert.ok(text(cad.drawingDxf(features, 1, true, true, instances, components)).includes('FRONT_VISIBLE'))
  assert.ok(cad.stl(part).length > 84)
  const drive: files.Instance = components[0].components[0].instances[1]
  drive.spin = 0
  near(cad.build(features, instances, components)!.analytic!.centroid[0], 20 + (10 * Math.PI) / (1 + Math.PI))
})
test('cross-group clearance, summed clashes and sweeps use leaf poses and preserve outer IDs', () => {
  const block = { ...stop, components: [], instances: [pose, { ...pose, x: 10 }] }
  const instances = [
    { ...pose, component: 1 },
    { ...pose, component: 1, x: 15 },
    { ...pose, component: 1, x: 1 },
  ]
  const c = cad.clearance([], instances, 0, 1, [block])
  near(c.distance, 3)
  near(c.first.x, 11)
  near(c.second.x, 14)
  const overlap = cad.interference([], instances, [block])
  assert.deepEqual(
    overlap.map(({ first, second }) => [first, second]),
    [[0, 2]],
  )
  near(overlap[0].volume, 24)
  const driven = { ...pose, component: 1, parent: 1, mate: 2, z: 4, travel_min: -4, travel_max: 0 }
  const sweep = cad.jointSweep(
    { features: [], components: [block], instances: [instances[0], driven] },
    1,
    1,
    3,
  )
  assert.equal(sweep.first_hit, 1)
  assert.equal(sweep.affected, 2)
  assert.match(sweep.csv, /,Interference,1,2,48\.0,/)
})
test('coincident children remain distinct solids in the default STEP export', () => {
  const pair = { ...stop, components: [], instances: [pose, pose] }
  const p = cad.build([], [{ ...pose, component: 1 }], [pair])!
  assert.equal(p.topology.shells, 2)
  assert.equal(text(cad.step(p)).match(/MANIFOLD_SOLID_BREP\(/g)?.length, 2)
})
test('reject empty, oversized and invalid child libraries even under a suppressed outer reference', () => {
  const wrap = (child: files.ComponentPart) => ({
    ...empty(),
    components: [child],
    instances: [{ ...pose, component: 1, suppressed: true }],
  })
  let deep: files.ComponentPart = mount
  for (let i = 0; i < 3; i++) deep = { ...mount, components: [deep] }
  for (const child of [
    { ...arm, instances: [{ ...pose, component: 2, suppressed: true }, pose] },
    { ...arm, instances: [{ ...pose, parent: 1 }] },
    { ...mount, instances: [pose] },
    { ...arm, instances: [{ ...pose, suppressed: true }] },
    { ...arm, instances: Array(33).fill(pose) },
    deep,
  ]) {
    const doc = wrap(child)
    assert.throws(() => read(doc))
    assert.throws(() => cad.build(doc.features, doc.instances, doc.components))
  }
  const tooMany = { ...project, instances: Array(17).fill({ ...pose, component: 1 }) }
  assert.throws(() => cad.build([], tooMany.instances, tooMany.components))
  assert.throws(() => read(tooMany))
})
