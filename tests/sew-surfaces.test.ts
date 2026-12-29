import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startQueries, type Surface, type XYZ } from '../src/queries.ts'
import { startEngine } from '../src/engine.ts'
const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const e = await startEngine(wasm),
  q = await startQueries(wasm)
const line = { degree: 1, knots: [0, 0, 1, 1] }
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const p = (x: number, y: number, z: number) => ({ x, y, z })
function face(a: XYZ, b: XYZ, c: XYZ, d: XYZ): Surface {
  return { u: line, v: line, points: [a, b, c, d] }
}
const a = p(0, 0, 0),
  b = p(10, 0, 0),
  c = p(0, 6, 0),
  d = p(10, 6, 0)
const A = p(0, 0, 4),
  B = p(10, 0, 4),
  C = p(0, 6, 4),
  D = p(10, 6, 4)
const roof = {
  u: quad,
  v: quad,
  points: [A, p(5, 0, 4), B, p(0, 3, 4), p(5, 3, 13), p(10, 3, 4), C, p(5, 6, 4), D],
}
const sheets = [
  face(a, b, c, d),
  face(a, c, A, C),
  face(b, d, B, D),
  face(C, D, c, d),
  face(A, a, B, b),
  roof,
]
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-8, x + ' vs ' + y)
function inspect(part: ReturnType<typeof e.sewSurfaces>, n: number) {
  const s = new TextDecoder().decode(e.step(part))
  assert.equal(s.split('B_SPLINE_SURFACE_WITH_KNOTS(').length - 1, n)
  assert.equal(s.split('=ADVANCED_FACE(').length - 1, n)
  assert.equal(s.split('=EDGE_CURVE(').length - 1, n * 2)
  assert.equal(s.split('=CLOSED_SHELL(').length - 1, 1)
  const uses = new Map<string, string[]>()
  for (const [, id, f] of s.matchAll(/=ORIENTED_EDGE\('',\*,\*,#(\d+),\.([TF])\.\)/g))
    uses.set(id, [...(uses.get(id) ?? []), f])
  assert.equal(uses.size, n * 2)
  for (const use of uses.values()) assert.deepEqual(use.sort(), ['F', 'T'])
  assert(e.stl(part).length > 84)
  return s
}
test('mismatched basis degrees and winding sew into a curved roof with source-based STEP and integrated properties', () => {
  const refined = q.insertKnot(roof, 'u', 0.3)
  const net = [...sheets.slice(0, -1), refined]
  const coarse = e.sewSurfaces(net, 4)
  const fine = e.sewSurfaces(net, 12)
  assert(coarse.analytic && fine.analytic)
  // z=4+36*u*(1-u)*v*(1-v). Mean z=5 and mean z²=16+8+1296/900.
  for (const part of [coarse, fine]) {
    const m = part.analytic!
    near(m.volume, 300)
    near(m.centroid[0], 5)
    near(m.centroid[1], 3)
    near(m.centroid[2], 2.544)
    assert(m.area > 248)
    assert.equal(part.topology.euler, 2)
  }
  assert(Math.abs(coarse.volume - 300) > Math.abs(fine.volume - 300))
  near(coarse.analytic.area, fine.analytic.area)
  net[5].points[0].x = 99
  const text = inspect(coarse, 6)
  assert.equal(text.split('=VERTEX_POINT(').length - 1, 8)
  assert(!text.includes('(99.0,'))
})
test('rational cylinder sector retains curved inner and outer surfaces and identical seam weights up to a scale', () => {
  const arc = (r: number, z: number) => ({
    u: quad,
    points: [p(r, 0, z), p(r, r, z), p(0, r, z)],
    weights: [1, Math.SQRT1_2, 1],
  })
  const lo = arc(4, 0),
    hi = arc(8, 0),
    top = arc(8, 10),
    bottom = arc(4, 10)
  const rounded = q.ruledSurface(hi, top)
  const net = [
    q.ruledSurface(lo, hi),
    q.ruledSurface(bottom, top),
    q.ruledSurface(lo, bottom),
    { ...rounded, weights: rounded.weights!.map((w) => w * 2) },
    face(lo.points[0], hi.points[0], bottom.points[0], top.points[0]),
    face(lo.points[2], hi.points[2], bottom.points[2], top.points[2]),
  ]
  const part = e.sewSurfaces(net, 10)
  near(part.analytic!.volume, 120 * Math.PI)
  near(part.analytic!.area, 84 * Math.PI + 80)
  near(part.analytic!.centroid[2], 5)
  near(part.analytic!.centroid[0], (4 * (8 ** 3 - 4 ** 3)) / (3 * Math.PI * 48))
  assert.match(inspect(part, 6), /RATIONAL_B_SPLINE_SURFACE/)
})
test('patch sewing refuses missing, duplicate, unmatched, singular and disjoint surfaces', () => {
  const broken = structuredClone(roof)
  broken.points[1].z += 1
  const singular = structuredClone(roof)
  singular.points[0] = singular.points[2]
  const other = sheets.map((s) => ({ ...s, points: s.points.map((v) => ({ ...v, x: v.x + 30 })) }))
  for (const rows of [
    sheets.slice(1),
    [...sheets, roof],
    [...sheets.slice(0, -1), broken],
    [...sheets.slice(0, -1), singular],
    [...sheets, ...other],
  ]) {
    assert.throws(() => e.sewSurfaces(rows), /patch|surface|seam/i)
  }
  for (const n of [0, 2.5, 100]) assert.throws(() => e.sewSurfaces(sheets, n))
})
test('resolve contact between grid stations, even with a valid sampled shell', () => {
  const cubic = { degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1] }
  const cap = (z: number) => ({
    u: cubic,
    v: quad,
    points: Array.from({ length: 12 }, (_, k) =>
      p(((k % 4) * 10) / 3, Math.floor(k / 4) * 3, k === 5 ? z : 4),
    ),
  })
  const bad = cap(-14.1)
  const good = cap(-13.9)
  assert(q.surface(bad, 1 / 3, 0.5).point.z < 0)
  assert(q.surface(bad, 3 / 8, 0.5).point.z > 0)
  assert(q.surface(good, 1 / 3, 0.5).point.z > 0)
  for (const steps of [4, 8, 12]) {
    const walls = sheets.slice(0, -1)
    assert.throws(() => e.sewSurfaces([...walls, bad], steps), /seam|surface/i)
    assert.throws(() => e.sewSurfaces([...walls, cap(-14)], steps), /seam|surface/i)
    near(e.sewSurfaces([...walls, good], steps).analytic!.volume, 60 * (4 - 17.9 / 12))
  }
})
test('reversing a decimal knot across a seam is independent of which patch is visited first', () => {
  const base = q.insertKnot(face(a, b, c, d), 'u', 0.3)
  const front = q.reverseSpline(q.insertKnot(face(A, a, B, b), 'v', 0.3), 'v')
  const sides = sheets.slice(1, 4)
  for (const pair of [
    [base, front],
    [front, base],
  ]) {
    const block = e.sewSurfaces([...pair, ...sides, face(A, B, C, D)])
    near(block.analytic!.volume, 240)
  }
})
