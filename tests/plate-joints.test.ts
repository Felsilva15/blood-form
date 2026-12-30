import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
function jointFixture(): Project {
  return {
    ...empty(),
    name: 'Joinery fixture',
    start_in_assembly: true,
    features: [feature({ name: 'Shelf', width: 70, length: 36, depth: 4 })],
    components: [
      {
        name: 'Riser',
        material: 'Steel',
        features: [feature({ name: 'Wall', width: 70, length: 24, depth: 3 })],
      },
    ],
    instances: [
      { x: 34, y: -16, z: 17, angle: 39, angle_y: 12, angle_x: 45, fixed: true },
      { x: 0, y: 21, z: 12, angle: 0, angle_x: 90, component: 1, parent: 1 },
    ],
  }
}

function machined(doc: Project, settings: Record<string, number | boolean>) {
  const plan = cad.plateJoints(doc, { first: 0, others: [1], ...settings })
  for (const { component, tools } of plan.edits)
    (component ? doc.components![component - 1].features : doc.features).push(...tools.map(feature))
  const saved = readProject(JSON.stringify(doc))
  const { features, instances, components } = saved
  const solid = cad.build(features, instances, components)!
  assert.equal(solid.topology.shells, 2)
  const step = new TextDecoder().decode(cad.step(solid))
  assert.equal(step.match(/MANIFOLD_SOLID_BREP\(/g)?.length, 2)
  assert.doesNotMatch(step, /NaN|Infinity/)
  assert.deepEqual(cad.interference(features, instances, components), [])
  return { saved, solid, plan }
}

test('butt and full lap finger joints use the same mating solids and opposite end bands', () => {
  for (const overlap of [true, false])
    for (const inverted of [false, true]) {
      const doc = jointFixture()
      if (overlap) doc.instances[1].y = 18
      const { saved, solid, plan } = machined(doc, { count: 2, fingers: true, inverted, edge_offset: 5 })
      const material = (inverted ? 46 : 24) * 4 * 3
      assert.equal(plan.tabs, inverted ? 3 : 2)
      close(solid.volume, 70 * 24 * 3 + 70 * (overlap ? 33 : 36) * 4)
      close(cad.build(saved.features)!.volume, 70 * (overlap ? 33 : 36) * 4 + material)
      close(cad.build(saved.components![0].features)!.volume, 70 * 24 * 3 - material)
    }
})

test('a T joint clears three mortises and subtracts only two chamfer tips per tenon', () => {
  const doc = jointFixture()
  doc.instances[1].z = 2
  const { saved, solid } = machined(doc, {
    count: 3,
    width: 10,
    end_gap: 5,
    clearance: 0.25,
    side_gap: 0.15,
    overhang: 1,
    chamfer: 0.5,
  })
  const expected = 70 * 36 * 4 + 3 * 4 * (10 * 4 - 0.25)
  close(cad.build(saved.features)!.volume, expected)
  close(solid.volume, expected + 70 * 24 * 3 - 3 * 10.5 * 4.3 * 3)
  assert.equal(solid.topology.euler, -2)
  assert.equal(saved.features[1].path.length, 6)
  assert.equal(saved.components![0].features[1].nx, 3)
})

test('a receiver built in place on Front gets an editable linked slot sketch', () => {
  const doc = jointFixture()
  doc.instances[1].angle_x = 0
  doc.instances[1].y = 19.5
  doc.components![0].features[0] = feature({ name: 'Upright', width: 70, length: 3, depth: 24, z: -12 })
  const { saved, solid } = machined(doc, { count: 2, fingers: true })
  const fs = saved.components![0].features
  assert.equal(fs[1].support, 1)
  assert.equal(fs[1].sketch, true)
  assert.equal(fs[2].profile, 2)
  close(solid.volume, 70 * 24 * 3 + 70 * 36 * 4)
})

test('invalid fits, shared and tab-linked inputs leave both source histories intact', () => {
  const d = jointFixture()
  const before = JSON.stringify(d)
  const args = { first: 0, others: [1], count: 3, width: 10 }
  assert.throws(() => cad.plateJoints(d, args, [1]), /Unlink/)
  for (const patch of [
    { count: 1.5 },
    { count: 101 },
    { count: -1 },
    { width: 40 },
    { spacing: 15 },
    { chamfer: 3 },
    { clearance: -1 },
    { others: [0] },
    { others: [] },
    { others: [13] },
    { jitter: 9.5 },
  ]) {
    assert.throws(() => cad.plateJoints(d, { ...args, ...patch }))
  }
  assert.equal(JSON.stringify(d), before)
  d.instances[1].suppressed = true
  assert.throws(() => cad.plateJoints(d, args), /active/)
})

test('router corner relief cuts match the disk segments outside the nominal slot', () => {
  for (const relief of [1, 2]) {
    const doc = jointFixture()
    doc.instances[1].z = 2
    const { solid, saved } = machined(doc, {
      count: 2,
      width: 12,
      end_gap: 10,
      clearance: 0.25,
      side_gap: 0.15,
      relief,
      bit: 2,
    })
    const area = 32 * Math.sin(Math.PI / 64) - (relief === 1 ? 1 : 0)
    const plate = 70 * 36 * 4 + 2 * 12 * 3 * 4 - 4 * area * 4
    const wall = 70 * 24 * 3 - 2 * 12.5 * 4.3 * 3 - 8 * area * 3
    close(solid.volume, plate + wall)
    close(cad.build(saved.features)!.volume, plate)
    close(cad.build(saved.components![0].features)!.volume, wall)
    assert.equal(solid.topology.euler, 0)
  }
})
