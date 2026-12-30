import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const pad = feature({ sketch: true, width: 10, length: 6 })
const plane = feature({ datum: 1, z: 12 })
const limit = feature({ profile: 1, reference_b: 2, z: 2, depth: 88 })
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)

test('a parallel datum controls depth and direction independent of target normal and stored depth', () => {
  for (const z of [12, -4])
    for (const reverse of [false, true]) {
      const p = cad.build([pad, { ...plane, z, reverse }, limit])!
      near(p.volume, 60 * Math.abs(z - 2))
      near(p.frames.get(2)!.origin[2], z)
      near(p.centroid[2], (z + 2) / 2)
      assert.equal(p.topology.euler, 2)
      assert.equal(new TextDecoder().decode(cad.step(p)).match(/=CLOSED_SHELL\(/g)?.length, 1)
    }
})
test('a point projects along the normal of a rotated sketch, preserving an exact cylinder', () => {
  const p = cad.build([
    feature({ datum: 5, dir_x: 3, dir_z: 4 }),
    feature({ datum: 3, x: 10, y: 80, z: 10 }),
    feature({ sketch: true, reference: 1, shape: 1, width: 8 }),
    { ...limit, profile: 3 },
  ])!
  assert.ok(p.analytic)
  near(p.analytic.volume, Math.PI * 16 * 12)
  near(p.analytic.centroid[0], 4.8)
  near(p.analytic.centroid[2], 6.4)
  assert.match(new TextDecoder().decode(cad.step(p)), /CYLINDRICAL_SURFACE/)
})
test('target follows expressions, suppression, reordering and save', () => {
  const doc = readProject(
    JSON.stringify({ ...empty(), features: [pad, { ...plane, parameters: 'z = 10' }, limit] }),
  )
  assert.throws(() => removeFeature(doc, 1))
  swapFeatures(doc.features, 0, 1)
  assert.equal(doc.features[2].reference_b, 1)
  near(cad.build(doc.features)!.volume, 480)
  doc.features[0].hidden = true
  assert.equal(cad.build(doc.features), null)
  doc.features[0].hidden = false
  doc.features[0].parameters = 'z = 14'
  near(cad.build(doc.features)!.volume, 720)
})
test('a pocket ends at the target, suppression restores the uncut solid and disables its end support', () => {
  const fs = [
    feature({ width: 30, length: 20, depth: 9 }),
    feature({ datum: 3, z: 3 }),
    { ...pad, z: 9 },
    { ...limit, profile: 3, z: 0, cut: true },
    feature({ datum: 1, reference: 4, z: 2 }),
  ]
  const p = cad.build(fs)!
  near(p.volume, 5040)
  near(p.frames.get(3)!.origin[2], 3)
  fs[1].hidden = true
  const q = cad.build(fs)!
  near(q.volume, 5400)
  assert(q.frames.get(3)!.error)
  assert.deepEqual([...q.inactive], [3, 4])
})
test('wrong target, invalid distances and incompatible extent modes are rejected before building a solid', () => {
  for (const target of [
    pad,
    { ...plane, z: 2 },
    { ...plane, z: 2.009 },
    { ...plane, support: 1 },
    feature({ datum: 4 }),
    { ...plane, z: -10000 },
  ])
    assert.throws(() => cad.build([pad, target, limit]))
  for (const change of [
    { symmetric: true },
    { second: 1 },
    { reference_b: 4 },
    { through: true, cut: true },
    { draft: 1 },
    { parameters: 'depth = 7' },
    { form: 1 },
  ])
    assert.throws(() => cad.build([pad, plane, { ...limit, ...change }]))
  near(cad.build([pad, plane, { ...limit, reference_b: 0 }])!.volume, 5280)
})
