import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = { x: 0, y: 0, z: 0, angle: 0 }
const block = feature({ width: 30, length: 16, depth: 6 })
const hole = feature({ width: 5, length: 4, depth: 3, x: 7, y: 3, z: 6, cut: true })
const pair = (features = [block, hole], copy = features): Project => ({
  ...empty(),
  features,
  components: [{ name: 'New stock', material: 'Steel', features: copy }],
  instances: [
    { ...p, fixed: true },
    { ...p, parent: 1, component: 1, x: 75, z: 8, angle: 10, angle_y: 15, mate: 1, spin: 20 },
  ],
})

test('independent part matches after retessellation and proper rigid motion, preserving document state', () => {
  const doc = pair(
    [block, hole],
    [
      feature({ ...block, width: 12, x: -9 }),
      feature({ ...block, width: 18, x: 6 }),
      hole,
      feature({ transform: 1, angle: 49, dir_x: 2, dir_y: -4, dir_z: 3, x: 28, z: 15 }),
    ],
  )
  doc.instances.push({ ...p, z: 30 }, { ...p, component: 1, suppressed: true })
  const saved = JSON.stringify(doc)
  const report = cad.identicalCopies(doc)
  assert.equal(report.incomplete, false)
  assert.equal(report.active, 3)
  assert.equal(report.groups.length, 1)
  assert.deepEqual(report.groups[0].sources, [
    { slot: 0, name: 'Part 1', material: 'Aluminum', owners: [0, 2] },
    { slot: 1, name: 'New stock', material: 'Steel', owners: [1] },
  ])
  assert.deepEqual(report.groups[0].selection, [0, 2, 1])
  assert.equal(JSON.stringify(doc), saved)
  assert.deepEqual(cad.identicalCopies(readProject(saved)), report)
})

test('same bounds, volume and area do not prove congruence or allow mirror substitution', () => {
  for (const x of [-7, 0, 7.001]) {
    const doc = pair([block, hole], [block, { ...hole, x }])
    const first = cad.build(doc.features)!
    const second = cad.build(doc.components![0].features)!
    assert.deepEqual(first.box, second.box)
    assert(Math.abs(first.volume - second.volume) < 1e-8)
    assert(Math.abs(first.area - second.area) < 1e-8)
    assert.deepEqual(cad.identicalCopies(doc), { active: 2, incomplete: false, groups: [] })
  }
})

test('a drilled sleeve, a tube primitive and repeated nested leaves share one shape', () => {
  const sleeve = feature({ shape: 8, width: 14, length: 8, depth: 12 })
  const doc = pair(
    [sleeve],
    [feature({ shape: 1, width: 14, depth: 12 }), feature({ shape: 1, width: 8, cut: true, through: true })],
  )
  doc.components![0] = {
    ...doc.components![0],
    components: [],
    instances: [p, { ...p, z: 15 }, { ...p, z: 30, suppressed: true }],
  }
  doc.instances.push({ ...p, x: -40, component: 1 })
  const report = cad.identicalCopies(readProject(JSON.stringify(doc)))
  assert.equal(report.active, 5)
  assert.equal(report.groups[0].count, 5)
  assert.deepEqual(report.groups[0].selection, [0, 1, 2])
  assert.deepEqual(report.groups[0].sources[1].owners, [1, 1, 2, 2])
})

test('coincident placements stay separate and edits or suppression change the next report', () => {
  const doc = pair()
  doc.instances = [p, p, { ...p, component: 1 }]
  assert.equal(cad.identicalCopies(doc).groups[0].count, 3)
  doc.components = [{ name: 'Altered', material: 'Steel', features: [block] }]
  const report = cad.identicalCopies(doc)
  assert.equal(report.groups[0].sources.length, 1)
  assert.deepEqual(report.groups[0].selection, [0, 1])
  doc.instances[0] = { ...p, suppressed: true }
  assert.deepEqual(cad.identicalCopies(doc).groups, [])
})

test('empty and all-suppressed assemblies produce no groups, broken links fail closed', () => {
  assert.equal(cad.identicalCopies(empty()).active, 0)
  const doc = pair()
  doc.instances = doc.instances.map((test) => ({ ...test, suppressed: true }))
  assert.equal(cad.identicalCopies(doc).active, 0)
  doc.instances[1].component = 5
  assert.throws(() => cad.identicalCopies(doc))
  doc.instances[1].component = 1
  doc.instances[1].parent = 2
  assert.throws(() => cad.identicalCopies(doc))
})
