import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const first = feature({ sketch: true, width: 30, length: 10 })
const second = feature({ sketch: true, width: 24, length: 20, support: 1, x: 6 })
const a = feature({ datum: 21, reference: 1 })
const b = feature({ datum: 21, reference: 2 })
const path = feature({ datum: 25, reference: 3, reference_b: 4 })
const bar = feature({ sketch: true, width: 2, length: 2, reference: 5 })
const sweep = feature({ form: 4, profile: 6, reference_c: 5 })
const sheetRows = [first, second, a, b, path, bar, sweep]
const tube = feature({ shape: 8, width: 40, length: 30, depth: 60 })
const wrap = feature({ datum: 26, reference: 2, reference_b: 1 })
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-7, x + ' vs ' + y)
const same = (actual: number[], goal: number[]) => {
  assert.equal(actual.length, goal.length)
  goal.forEach((v, i) => near(actual[i], v))
}
test('intersect bounded planar sheets, use the clipped line for a linked sweep and edit its endpoints', () => {
  same(cad.curvePaths(sheetRows)[0].vertices, [-6, 0, 0, 15, 0, 0])
  near(cad.build(sheetRows)!.volume, 84)
  const doc = readProject(JSON.stringify({ ...empty(), features: sheetRows }))
  swapFeatures(doc.features, 2, 3)
  assert.throws(() => removeFeature(doc, 2))
  doc.features[1].x = 0
  doc.features[4].reverse = true
  same(cad.curvePaths(doc.features)[0].vertices, [12, 0, 0, -12, 0, 0])
  near(cad.build(doc.features)!.volume, 96)
  doc.features[0].hidden = true
  assert.equal(cad.build(doc.features), null)
})
test('ellipse intersections use the exact section, including off-center cuts', () => {
  const rows = [{ ...first, shape: 5, width: 20 }, { ...second, x: 0, z: 3 }, a, b, path]
  same(cad.curvePaths(rows)[0].vertices, [-8, -3, 0, 8, -3, 0])
  rows[1].z = 5
  assert.throws(() => cad.build(rows))
  for (const change of [{ support: 0 }, { z: 6 }, { x: 60 }])
    assert.throws(() => cad.build([first, { ...second, ...change }, a, b, path]))
})
test('a wrap traces a closed developed rectangle without altering the solid or collapsing at a seam', () => {
  const rows = [tube, first, wrap]
  const p = cad.build(rows)!
  near(p.analytic!.volume, Math.PI * 175 * 60)
  const xyz = cad.curvePaths(rows)[0].vertices
  same(xyz.slice(0, 3), xyz.slice(-3))
  assert(xyz.length > 15)
  for (let i = 0; i < xyz.length; i += 3) {
    near(Math.hypot(xyz[i], xyz[i + 1]), 20)
    assert(xyz[i + 2] >= 25 && xyz[i + 2] <= 35)
    assert(Math.abs(Math.atan2(xyz[i + 1], xyz[i])) <= 0.75 + 1e-8)
  }
  const step = new TextDecoder().decode(cad.step(p))
  assert.match(step, /CYLINDRICAL_SURFACE/)
  const dxf = new TextDecoder().decode(cad.curveDxf(rows, 2))
  assert.match(dxf, /70\n9\n/)
  assert.equal(dxf.match(/\bVERTEX\b/g)?.length, xyz.length / 3 - 1)
  const moved = cad.curvePaths([tube, first, { ...wrap, angle: 180, offset_y: 6 }])[0].vertices
  near(moved[0], -xyz[0])
  near(moved[2], xyz[2] + 6)
  const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
  swapFeatures(doc.features, 0, 1)
  doc.features[1].width = 50
  near(Math.hypot(...cad.curvePaths(doc.features)[0].vertices.slice(0, 2)), 25)
  doc.features[0].hidden = true
  assert.deepEqual(cad.curvePaths(doc.features), [])
})
test('a wrap rejects overhangs, extra turns, the wrong support and noncylindrical bodies', () => {
  for (const fs of [
    [tube, { ...first, length: 68 }, wrap],
    [tube, { ...first, width: 130 }, wrap],
    [tube, first, { ...wrap, reference_b: 2 }],
    [feature({ shape: 7 }), first, wrap],
    [feature({}), first, wrap],
    [tube, first, feature({ shape: 1, width: 8, z: 60 }), wrap],
  ])
    assert.throws(() => cad.build(fs))
})
