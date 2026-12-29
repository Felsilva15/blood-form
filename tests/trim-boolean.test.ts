import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startQueries, type TrimLoops } from '../src/queries.ts'
import { startEngine } from '../src/engine.ts'
const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const q = await startQueries(wasm),
  e = await startEngine(wasm)
const line = { degree: 1, knots: [0, 0, 1, 1] }
const uv = (u: number, v: number) => ({ u, v })
const rect = (a: number, b: number, c: number, d: number) => [uv(a, b), uv(c, b), uv(c, d), uv(a, d)]
const p = (x: number, y: number, z: number) => ({ x, y, z })
const s = { u: line, v: line, points: [p(0, 0, 0), p(10, 0, 4), p(0, 10, 4), p(10, 10, 0)] }
const x = [rect(0, 0.25, 1, 0.75)],
  y = [rect(0.25, 0, 0.75, 1)]
const full = [rect(0, 0, 1, 1)]
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-8, a + ' vs ' + b)
function check(regions: TrimLoops[], count: number, area: number) {
  assert.equal(regions.length, count)
  let total = 0
  for (const region of regions) {
    total += q.trimSurface(s, region, 8).uvArea
    const prism = e.extrudeSurface(s, region, p(0, 0, 2), 8)
    near(prism.analytic!.volume, q.trimSurface(s, region).uvArea * 200)
    const step = new TextDecoder().decode(e.step(prism))
    assert.equal(step.split('=FACE_BOUND(').length - 1, 2 * (region.length - 1))
    assert.match(step, /CLOSED_SHELL/)
  }
  near(total, area)
}
test('transverse trim Boolean works through curved surface extrusion and STEP', () => {
  const joined = q.combineTrims(s, x, y, 'union')
  assert.equal(joined[0][0].length, 12)
  check(joined, 1, 0.75)
  check(q.combineTrims(s, x, y, 'intersection'), 1, 0.25)
  check(q.combineTrims(s, x, y, 'cut'), 2, 0.25)
})
test('shared edges, partial overlap, reversed and identical wires', () => {
  const a = [rect(0, 0, 0.5, 1)],
    b = [rect(0.5, 0.3, 0.9, 0.7)]
  check(q.combineTrims(s, a, b, 'union'), 1, 0.66)
  check(q.combineTrims(s, b, a, 'intersection'), 0, 0)
  check(q.combineTrims(s, a, b, 'cut'), 1, 0.5)
  check(q.combineTrims(s, full, [full[0].toReversed()], 'cut'), 0, 0)
  check(q.combineTrims(s, full, [full[0].toReversed()], 'union'), 1, 1)
  check(q.combineTrims(s, full, x, 'cut'), 2, 0.5)
  check(q.combineTrims(s, full, x, 'intersection'), 1, 0.5)
})
test('nested voids and islands retain orientation after subtracting a frame', () => {
  const ring = [rect(0.1, 0.1, 0.9, 0.9), rect(0.2, 0.2, 0.8, 0.8)]
  const result = q.combineTrims(s, full, ring, 'cut')
  assert.deepEqual(result.map((r) => r.length).sort(), [1, 2])
  check(result, 2, 0.72)
  const slit = [rect(0.4, 0, 0.6, 1)]
  check(q.combineTrims(s, ring, slit, 'intersection'), 2, 0.04)
  check(q.combineTrims(s, ring, slit, 'cut'), 2, 0.24)
})
test('non-unit domains and oblique, coincident trim edges', () => {
  const diamond = [uv(0, 0.5), uv(0.5, 1), uv(1, 0.5), uv(0.5, 0)]
  const tri = [uv(0.25, 0.25), uv(0.5, 0.5), uv(0.75, 0.25), uv(0.5, 0)]
  check(q.combineTrims(s, [diamond], [tri], 'cut'), 1, 0.375)
  const net = { ...s, u: { degree: 1, knots: [2, 2, 6, 6] } }
  const result = q.combineTrims(net, [rect(2, 0, 5, 0.5)], [rect(3, 0.25, 6, 1)], 'intersection')
  near(q.trimSurface(net, result[0]).uvArea, 0.5)
})
test('refuse point contact, bad operations and invalid operands', () => {
  assert.throws(
    () => q.combineTrims(s, [rect(0, 0, 0.5, 0.5)], [rect(0.5, 0.5, 1, 1)], 'union'),
    /invalid trim/i,
  )
  assert.throws(() => q.combineTrims(s, x, y, 'missing' as 'cut'), /invalid trim/i)
  assert.throws(() => q.combineTrims(s, x, [], 'cut'), /invalid trim/i)
})

test('every pair of rectangles on third-interval stations is independent of edge traversal', () => {
  // Endpoints include both 1/3 and 1 - 2/3. Adjacent strips must use the
  // same stations even when intersection parameters round differently.
  const windows = []
  for (let a = 0; a < 3; a++)
    for (let b = 0; b < 3; b++)
      for (let c = a + 1; c <= 3; c++)
        for (let d = b + 1; d <= 3; d++) {
          windows.push({ a, b, c, d, loops: [rect(a / 3, b / 3, c / 3, d / 3)], area: (c - a) * (d - b) })
        }
  for (const a of windows)
    for (const b of windows) {
      const w = Math.min(a.c, b.c) - Math.max(a.a, b.a),
        h = Math.min(a.d, b.d) - Math.max(a.b, b.b)
      const overlap = Math.max(0, w) * Math.max(0, h)
      for (const [op, area] of [
        ['union', a.area + b.area - overlap],
        ['cut', a.area - overlap],
        ['intersection', overlap],
      ] as const) {
        if (w === 0 && h === 0 && op === 'union') {
          assert.throws(() => q.combineTrims(s, a.loops, b.loops, op), /invalid trim/i)
          continue
        }
        const result = q.combineTrims(s, a.loops, b.loops, op)
        near(
          result.reduce((sum, loops) => sum + q.trimSurface(s, loops, 4).uvArea, 0),
          area / 9,
        )
      }
    }
})
