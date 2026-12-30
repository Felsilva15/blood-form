import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'

const at = { x: 0, y: 0, z: 0, angle: 0 }
const stock = [feature({ width: 20, length: 10, depth: 4 })]
const base: Project = {
  ...empty(),
  material: 'Steel',
  features: stock,
  instances: [
    { ...at, fixed: true },
    { ...at, x: 50 },
  ],
}
const reopen = (doc: unknown) => readProject(JSON.stringify(doc))
test('version 1 preserves optional occurrence appearance in assembly configurations, embedded parts and plain instances', () => {
  assert.deepEqual(reopen(base), base)
  const placed = { ...at, appearance: 'Brass' }
  const colored = {
    ...base,
    instances: [placed],
    components: [{ name: 'Nested', material: 'Steel', features: stock, instances: [placed], components: [] }],
    assembly_configurations: [{ name: 'Warm', material: 'Steel', materials: [], instances: [placed] }],
  }
  assert.deepEqual(reopen({ ...base, instances: [placed] }).instances, [placed])
  assert.deepEqual(reopen(colored), colored)
  for (const appearance of ['rainbow', '', 1, null, {}]) {
    assert.throws(() => reopen({ ...base, instances: [{ ...at, appearance }] }))
    assert.throws(() =>
      reopen({
        ...colored,
        assembly_configurations: [
          { ...colored.assembly_configurations[0], instances: [{ ...at, appearance }] },
        ],
      }),
    )
  }
  assert.throws(() => reopen({ ...base, version: 2 }))
})

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
test('inspect a physical steel member with a brass finish, a suppressed parent and an overlapping sibling', () => {
  const doc = reopen({
    ...base,
    instances: [
      { ...at, x: 9, y: 5, z: 2, angle: 90, suppressed: true },
      { ...at, x: 10, parent: 1, appearance: 'Brass' },
      { ...at, x: 10, parent: 1 },
    ],
  })
  const selected = cad.inspectOccurrence(doc, 1)
  assert.deepEqual(selected, cad.inspectOccurrence(doc, 2))
  near(selected.grams, (20 * 10 * 4 * 7.85) / 1000)
  near(selected.volume, 800)
  near(selected.area, 640)
  assert.equal(selected.shells, 1)
  selected.center.forEach((x, i) => near(x, [9, 15, 4][i]))
  selected.bounds.forEach((x, i) => near(x, [4, 5, 2, 14, 25, 6][i]))
  const pattern = cad.instancePattern(doc.instances, { source: 1, count: 2, step_x: 30 })
  assert.equal(pattern[0].appearance, 'Brass')
  assert.equal(cad.rebase(doc.instances, 1, 0).appearance, 'Brass')
  for (const bad of [0, -1, 3, 1.5, 2 ** 32 + 1, NaN])
    assert.throws(() => cad.inspectOccurrence(doc, bad), /active instance/)
  assert.throws(() => cad.inspectOccurrence({ ...doc, features: [feature({ width: 0 })] }, 1))
  assert.deepEqual(cad.inspectOccurrence(doc, 1), selected)
})

test('Twin roller carriage reports each truck as a mixed-material occurrence without changing the physical assembly', () => {
  const source = readProject(new TextDecoder().decode(gallery.read(320, 3)))
  assert.equal(source.name, 'Twin roller carriage')
  const doc = structuredClone(source)
  doc.instances[1].appearance = 'Graphite'
  const truck = cad.inspectOccurrence(reopen(doc), 1)
  assert.equal(truck.shells, 3)
  const bolster = 14 * 26 * 10
  const rollers = 2 * Math.PI * 9 ** 2 * 5
  near(truck.volume, bolster + rollers)
  near(truck.grams, (bolster * 7.85 + rollers * 8.5) / 1000)
  near(truck.area, 2 * (14 * 26 + 14 * 10 + 26 * 10) + 2 * 2 * Math.PI * 9 * (9 + 5))
  truck.center.forEach((x, i) => near(x, [-29, 0, 10][i]))
  near(cad.inspectOccurrence(doc, 2).center[0], 29)
  const before = cad.principalInertia(source, true)
  assert.deepEqual(cad.principalInertia(doc, true), before)
  const part = cad.build(doc.features, doc.instances, doc.components, doc.material)!
  assert.equal(part.topology.shells, 7)
  near(part.weighed!.mass, cad.inspectOccurrence(doc, 0).grams + 2 * truck.grams)
  near(part.analytic!.volume, 90 * 26 * 4 + 2 * truck.volume)
})
