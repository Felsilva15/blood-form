import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ name: 'Inlet', sketch: true, width: 30, length: 20 })
const top = feature({ name: 'Outlet', sketch: true, width: 16, length: 10, z: 12, x: 3 })
const loft = feature({ name: 'Transition', shell_kind: 26, profiles: [1, 2] })
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-5, actual + ' vs ' + expected)
// Integrate the product of linearly varying width and length.
const prism = (a: number, b: number, c: number, d: number, h: number) =>
  (h * (2 * a * b + a * d + b * c + 2 * c * d)) / 6
test('loft interpolates arbitrary parallel rectangle stations and follows profile changes', () => {
  const rows = [base, top, loft]
  const v = prism(30, 20, 16, 10, 12)
  const part = cad.build(rows)!
  near(part.volume, v)
  assert.equal(part.topology.euler, 2)
  assert.equal(cad.build([base, { ...top, hidden: true }, loft]), null)
  near(cad.build([base, { ...top, length: 14 }, loft])!.volume, prism(30, 20, 16, 14, 12))
  const end = feature({ ...base, z: 22, width: 32, length: 30 })
  for (const profiles of [
    [1, 2, 3],
    [3, 2, 1],
  ]) {
    const doc = readProject(JSON.stringify({ ...empty(), features: [base, top, end, { ...loft, profiles }] }))
    near(cad.build(doc.features)!.volume, v + prism(16, 10, 32, 30, 10))
    assert.throws(() => removeFeature(doc, 1))
  }
})
test('different section vertex counts meet without a seam or a hidden cap', () => {
  const ring = { ...top, shape: 1 }
  const part = cad.build([base, ring, loft])!
  // Mixed area for a rectangle and an inscribed regular polygon containing the cardinal points.
  near(part.volume, (12 * (600 + 64 * 64 * Math.sin(Math.PI / 64) + 50 * 8)) / 3)
  assert.equal(part.topology.euler, 2)
  assert.match(new TextDecoder().decode(cad.step(part)), /BREP/)
  const turned = cad.build([base, { ...ring, shape: 3, sides: 7, angle: 39 }, loft])!
  assert.equal(turned.topology.euler, 2)
})
test('loft cuts, joins and intersects as a single tool, also on Front', () => {
  const stock = feature({ width: 60, length: 50, depth: 30 })
  const v = prism(30, 20, 16, 10, 12)
  for (const op of [{ cut: true }, { intersect: true }]) {
    const part = cad.build([
      stock,
      { ...base, z: 4 },
      { ...top, z: 16 },
      { ...loft, profiles: [2, 3], ...op },
    ])!
    near(part.volume, op.cut ? 90000 - v : v)
  }
  near(
    cad.build([stock, { ...base, z: 30 }, { ...top, z: 42 }, { ...loft, profiles: [2, 3] }])!.volume,
    90000 + v,
  )
  near(cad.build([{ ...base, support: 1 }, { ...top, support: 1 }, loft])!.volume, v)
})
test('loft refuses coinciding, out of order, concave, missing or tilted sections before creating a tool', () => {
  for (const row of [
    { ...top, z: 0 },
    { ...top, support: 1 },
    { ...top, sketch: false },
    { ...top, nx: 2, dx: 30 },
    {
      ...top,
      shape: 4,
      path: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0.4, y: 0.4 },
        { x: 0, y: 1 },
      ],
    },
  ]) {
    assert.throws(() => cad.build([base, row, loft]))
  }
  for (const profiles of [[], [1], [1, 1], [0, 2], [1, 4], [1, 2, 3]]) {
    assert.throws(() => cad.build([base, top, { ...base, z: 7 }, { ...loft, profiles }]))
  }
})
