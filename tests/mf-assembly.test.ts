import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject, type Project } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const doc = (id: number) => readProject(new TextDecoder().decode(gallery.read(id, 3)))
const build = (p: Project) => cad.build(p.features, p.instances, p.components)!
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-7, x + ' vs ' + y)
const roundTrip = (p: Project) => {
  const parsed = readProject(cad.import3mf(cad.assembly3mf(p)))
  const q = structuredClone(readProject(JSON.stringify(parsed)))
  assert.equal(q.start_in_assembly, true)
  assert.equal(q.name, p.name)
  const a = build(p),
    b = build(q)
  near(a.volume, b.volume)
  near(a.area, b.area)
  assert.equal(a.topology.euler, b.topology.euler)
  assert.equal(a.topology.shells, b.topology.shells)
  for (let i = 0; i < 3; i++) {
    near(a.centroid[i], b.centroid[i])
    near(a.box.min[i], b.box.min[i])
    near(a.box.max[i], b.box.max[i])
  }
  return q
}

test('3MF round trip retains shared nested definitions and propagates a source edit to both towers', () => {
  const p = doc(465)
  const q = roundTrip(p)
  assert.equal(q.components!.length, 1)
  assert.deepEqual(
    q.instances.map((i) => i.component),
    [1, 1],
  )
  near(q.instances[0].angle, 30)
  near(q.instances[1].angle, -30)
  const tower = q.components![0]
  assert.equal(tower.name, 'L & R towers')
  assert.deepEqual(
    tower.components!.map((c) => c.name),
    ['Gauge block', 'Gauge shoe'],
  )
  assert.deepEqual(
    tower.instances!.map((i) => i.z),
    [3, 0],
  )
  const before = build(q)
  near(before.volume, 1632)
  near(before.area, 1808)
  near(before.centroid[2], 49 / 17)
  tower.components![0].features.at(-1)!.depth = 6
  near(build(roundTrip(q)).volume, 1632 + 2 * 2 * 12 * 8)
})

test('3MF preserves solved compound rotations and special characters while omitting suppressed occurrences', () => {
  const p = structuredClone(doc(465))
  p.name = '<Rack> "A" & B'
  const children = p.components![0].components!
  children[0] = { ...children[0], name: "Gauge's <rod>" }
  p.instances[0].angle_x = 31
  p.instances[1].angle_y = -19
  p.components![0].instances![0].angle = 20
  p.instances.push({ ...p.instances[0], suppressed: true })
  const q = roundTrip(p)
  assert.equal(q.instances.length, 2)
  assert.equal(q.components![0].components![0].name, "Gauge's <rod>")
  for (const id of [35, 267, 328, 398]) roundTrip(doc(id))
})

test('3MF assembly refuses ambiguous contacts, broken references, unsupported names and excessive depth', () => {
  for (const id of [228, 308, 343]) assert.throws(() => cad.assembly3mf(doc(id)), /3MF assembly/)
  const p = doc(465)
  p.instances[0].component = 99
  assert.throws(() => cad.assembly3mf(p))
  for (const name of ['Ø gauge', 'x'.repeat(65)]) {
    const q = doc(465)
    q.name = name
    assert.throws(() => cad.assembly3mf(q))
  }
  const q = doc(465)
  for (let n = 0; n < 6; n++) {
    const inner = q.components![0]
    q.components = [
      {
        name: 'Layer',
        material: 'Steel',
        features: [],
        components: [inner],
        instances: [{ x: 0, y: 0, z: 0, angle: 0, component: 1 }],
      },
    ]
  }
  assert.throws(() => cad.assembly3mf(q))
})
