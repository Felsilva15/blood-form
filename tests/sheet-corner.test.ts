import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, readProject, removeFeature, feature, type Feature } from '../src/project.ts'
const e = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const guide = feature({ datum: 39, rail: [p(0, 0), p(36, 0)] })
const flat = feature({ datum: 27, profiles: [1], dir_y: 1, dir_z: 0, depth: 12 })
const wall = feature({ datum: 27, profiles: [1], depth: 16 })
const fillet = feature({ datum: 46, profiles: [2, 3], sheet_edge: 4, radius: 3 })
const bevel = feature({ datum: 47, profiles: [2, 3], sheet_edge: 4, width: 2, length: 4 })
const cut = (from: number, via: number) => feature({ datum: 48, profiles: [from, via] })
const restore = (from: number) => feature({ datum: 49, profiles: [from] })
const step = (rows: Feature[], index = rows.length - 1) => new TextDecoder().decode(e.sheetStep(rows, index))
const project = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
function near(x: number, y: number, tol = 1e-7) {
  assert(Math.abs(x - y) < tol, x + ' vs ' + y)
}

test('Automatic surface fillet uses the tangent distance of an oblique intersection on reversed supports', () => {
  for (const angle of [22, 45, 60, 90, 110, 145]) {
    const a = (angle * Math.PI) / 180
    const arm = { ...wall, dir_y: Math.cos(a), dir_z: Math.sin(a), profiles: [3] }
    const rev = { ...guide, rail: [...guide.rail].reverse() }
    const rows = [guide, flat, rev, arm, { ...fillet, profiles: [2, 4], parameters: 'radius = 1 + 1' }]
    const doc = project(rows)
    const d = 2 / Math.tan(a / 2)
    for (const f of [rows.at(-1)!, { ...rows.at(-1)!, sheet_edge: 0, target_edge: 0, reverse: true }]) {
      doc.features[4] = f
      assert.equal(e.build(doc.features), null)
      for (const v of [0, 0.25, 0.5, 0.75, 1]) {
        const r = e.curvature(doc.features, 4, 0.25, v)
        near(r.point.x, 9)
        near(Math.hypot(r.point.y - d, r.point.z - 2), 2)
        near(Math.abs(r.mean), 0.25)
        near(r.gaussian, 0)
        if (v === 0) near(r.point.y, d)
        if (v === 1) near(r.point.z, d * Math.sin(a))
      }
      assert.match(step(doc.features), /RATIONAL_B_SPLINE_SURFACE/)
    }
    assert.throws(() => e.build([...rows.slice(0, -1), { ...rows.at(-1)!, sheet_edge: 0 }]))
  }
})

test('Chamfer, dual contact trims, suppression and untrim regenerate after a setback edit', () => {
  const doc = project([guide, flat, wall, bevel, cut(2, 4), cut(3, 4), restore(5)])
  const rows = doc.features
  for (const i of [1, 2, 3, 4]) assert.throws(() => removeFeature(doc, i))
  for (const w of [2, 6]) {
    rows[3].parameters = 'let span = ' + w + '\nwidth = span\nlength = span + 1'
    assert.equal(e.build(rows), null)
    const q = e.curvature(rows, 3, 0.5, 0.5)
    near(q.point.y, w / 2)
    near(q.point.z, (w + 1) / 2)
    for (const [i, v] of [
      [4, w / 12],
      [5, (w + 1) / 16],
    ]) {
      assert.throws(() => e.curvature(rows, i, 0.5, v - 0.01), /Outside/)
      e.curvature(rows, i, 0.5, v + 0.01)
      assert.equal(step(rows, i).match(/=EDGE_CURVE\(/g)?.length, 4)
    }
    near(e.curvature(rows, 6, 0.5, 0).point.y, 0)
  }
  rows[3].hidden = true
  assert.deepEqual(
    e.patchWires(rows).map((r) => r.index),
    [1, 2],
  )
  assert.throws(() => step(rows))
  rows[3].hidden = false
  assert.equal(e.patchWires(rows).length, 6)
  assert.throws(() => e.build([...rows, cut(7, 4)]))
})

test('Rolling along a twisted side wall solves a changing contact point and trims both skins', () => {
  const top = feature({ datum: 23, reference: 3, rail: [p(12, 0), p(24, 3), p(36, 3)] })
  const rows = project([
    guide,
    flat,
    feature({ datum: 3, z: 16 }),
    top,
    feature({ datum: 28, profiles: [1, 4] }),
    { ...fillet, profiles: [2, 5] },
    cut(2, 6),
    cut(5, 6),
  ]).features
  assert.equal(e.build(rows), null)
  for (const t of [0, 0.21, 0.5, 0.78, 1]) {
    const a = e.curvature(rows, 5, t, 0)
    near(a.point.z, 0)
    near(Math.abs(a.axis.z), 1, 1e-6)
    const b = e.curvature(rows, 5, t, 1)
    const x = b.point.x / 36
    const rise = 3 * x * x * (3 - 2 * x)
    near(b.point.y, (b.point.z * rise) / 16, 0.00015)
    const center = p(a.point.x, a.point.y, 3)
    for (const v of [0.25, 0.5, 0.75, 1]) {
      const { x, y, z } = e.curvature(rows, 5, t, v).point
      near(Math.hypot(x - center.x, y - center.y, z - center.z), 3, 0.00015)
    }
  }
  for (const i of [5, 6, 7]) assert.match(step(rows, i), /OPEN_SHELL/)
})

test('Reject missing, oversized, degenerate and fully trimmed corners', () => {
  for (const f of [
    { ...fillet, radius: 0 },
    { ...fillet, radius: 12 },
    { ...bevel, width: -1 },
    { ...bevel, length: 16 },
    { ...fillet, sheet_edge: 5 },
    cut(2, 3),
    restore(3),
  ]) {
    assert.throws(() => e.build([guide, flat, wall, f]))
  }
  assert.throws(() => e.build([guide, flat, flat, fillet]))
  assert.throws(() => e.build([guide, flat, wall, { ...fillet, profiles: [1, 3] }]))
  assert.throws(() => project([guide, flat, wall, { ...fillet, sheet_edge: 5 }]))
})
