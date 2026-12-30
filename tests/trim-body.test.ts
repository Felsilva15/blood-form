import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const base = feature({ name: 'Base', width: 40, length: 24, depth: 8 })
const datum = feature({ name: 'Parting plane', datum: 1, z: 3 })
const ports = feature({ name: 'Ports', width: 6, length: 4, nx: 2, dx: 16, cut: true, through: true })
const trim = feature({ name: 'Trim body', shell_kind: 23, reference: 2, open_face: 1 })
const start = [base, datum, ports]
const all = [...start, trim]

test('two complementary trims conserve material, retain through ports and give the caps an owner', () => {
  for (const side of [1, 2]) {
    const fs = [...start, { ...trim, open_face: side }]
    const part = cad.build(fs)!
    near(part.volume, 912 * (side === 1 ? 3 : 5))
    near(part.centroid[2], side === 1 ? 1.5 : 5.5)
    assert.equal(part.topology.euler, -2)
    assert(part.mesh.source.includes(3))
    assert(!part.mesh.source.includes(999))
    assert.equal(part.analytic, null)
    assert.match(new TextDecoder().decode(cad.step(part)), /MANIFOLD_SOLID_BREP/)
    assert(cad.stl(part).length > 84)
    near(cad.sectionCurves(fs, { axis: 2, percent: 50 }).area, 912)
  }
})

test('subsequent cuts and joins respect the removed material and survive a second trim', () => {
  const hole = feature({ width: 4, length: 5, through: true, cut: true })
  const tab = feature({ width: 5, length: 8, z: 2, depth: 5 })
  near(cad.build([...all, hole])!.volume, (912 - 20) * 3)
  const raised = [...all, tab]
  near(cad.build(raised)!.volume, 912 * 3 + 40 * 4)
  const second = [...raised, { ...datum, z: 5 }, { ...trim, reference: 6 }]
  near(cad.build(second)!.volume, 912 * 3 + 40 * 2)
  near(cad.build([...second, { ...hole, width: 2 }])!.volume, 912 * 3 + 40 * 2 - 10 * 5)
  const moved = [...all, feature({ transform: 1, z: 10 }), hole]
  near(cad.build(moved)!.volume, (912 - 20) * 3)
})

test('a trim follows its plane and degeneracy is explicit', () => {
  near(cad.build([base, { ...datum, z: 6 }, ports, trim])!.volume, 912 * 6)
  near(cad.build([...start, { ...trim, hidden: true }])!.volume, 912 * 8)
  const lost = cad.build([base, { ...datum, hidden: true }, ports, trim])!
  assert(lost.inactive.has(3))
  near(lost.volume, 912 * 8)
  for (const z of [-1, 0, 8, 9])
    assert.throws(() => cad.build([base, { ...datum, z }, ports, trim]), /cross the interior/)
  for (const bad of [
    { reference: 0 },
    { reference: 1 },
    { reference: 5 },
    { open_face: 0 },
    { open_face: 3 },
    { cut: true },
    { sketch: true },
    { through: true },
    { thickness: 1 },
    { nx: 2 },
  ])
    assert.throws(() => cad.build([...start, { ...trim, ...bad }]))
  const round = feature({ shape: 1, width: 10, depth: 8 })
  assert(cad.build([round, datum, { ...trim, hidden: true }])!.analytic)
  const sliced = cad.build([round, datum, trim])!
  assert.equal(sliced.analytic, null)
  assert(sliced.volume > 235 && sliced.volume < 236)
})

test('v1 history protects the selected trim plane and remaps its index after reorder', () => {
  const doc = readProject(JSON.stringify({ ...empty(), features: all }))
  assert.throws(() => removeFeature(doc, 1), /dependent/)
  swapFeatures(doc.features, 1, 2)
  assert.equal(doc.features[3].reference, 3)
  near(cad.build(doc.features)!.volume, 912 * 3)
  for (const bad of [{ reference: 0 }, { reference: 4 }, { open_face: 0 }, { open_face: 4 }])
    assert.throws(() => readProject(JSON.stringify({ ...doc, features: [...start, { ...trim, ...bad }] })))
})
