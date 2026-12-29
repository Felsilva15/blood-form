import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startQueries, type Curve, type Surface, type XYZ } from '../src/queries.ts'
const q = await startQueries(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0): XYZ => ({ x, y, z })
const line = (y: number, z = 0): Curve => ({
  u: { degree: 1, knots: [0, 0, 1, 1] },
  points: [p(-4, y, z), p(4, y, z)],
})
const arc = (z: number, radius: number, scale = 1): Curve => ({
  u: { degree: 2, knots: [0, 0, 0, 1, 1, 1] },
  points: [p(radius, 0, z), p(radius, radius, z), p(0, radius, z)],
  weights: [scale, Math.SQRT1_2 * scale, scale],
})
function same(a: XYZ, b: XYZ, tolerance = 1e-8) {
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < tolerance, JSON.stringify({ a, b }))
}
function checkRows(s: Surface, profiles: Curve[], stations: number[]) {
  profiles.forEach((curve, i) => {
    const iso = q.isoCurve(s, 'v', stations[i])
    for (const t of [0, 0.13, 0.28, 0.5, 0.66, 0.83, 1]) {
      const u = s.u.knots[0] + t * (s.u.knots.at(-1)! - s.u.knots[0])
      const expected = q.curve(curve, curve.u.knots[0] + t * (curve.u.knots.at(-1)! - curve.u.knots[0]))
      const hit = q.surface(s, u, stations[i])
      same(hit.point, expected.point)
      same(q.curve(iso, u).point, expected.point)
    }
  })
}
function openStep(s: Surface) {
  const step = q.surfaceStep(s)
  assert.ok(step)
  const text = new TextDecoder().decode(step)
  assert.match(text, /=OPEN_SHELL\(/)
  assert.match(text, /B_SPLINE_SURFACE_WITH_KNOTS\(/)
  assert.doesNotMatch(text, /CLOSED_SHELL|FACETED_BREP/)
  assert.equal(text.match(/=EDGE_CURVE\(/g)?.length, 4)
  return text
}

test('nonuniform cubic skin recovers an entire cubic graph including second derivatives', () => {
  const stations = [-2, -1, 0, 2, 3, 5]
  const f = (v: number) => v ** 3 - 3 * v
  const profiles = stations.map((v) => line(v, f(v)))
  const s = q.skinSurface(profiles, stations)
  assert.deepEqual(s.v, { degree: 3, knots: [-2, -2, -2, -2, 1 / 3, 5 / 3, 5, 5, 5, 5] })
  assert.equal(s.weights, undefined)
  checkRows(s, profiles, stations)
  for (const t of [-2, -1.375, 0.3, 1, 3.625, 5]) {
    const hit = q.surface(s, 0.25, t)
    same(hit.point, p(-2, t, f(t)))
    same(hit.dv, p(0, 1, 3 * t * t - 3))
    same(q.surfaceCurvature(s, 0.25, t).dvv, p(0, 0, 6 * t))
  }
  openStep(s)
})

test('mixed degrees, domains and distinct interior knots share an exact common section basis', () => {
  const profiles: Curve[] = [
    { u: { degree: 1, knots: [-2, -2, 4, 4] }, points: line(0).points },
    {
      u: { degree: 2, knots: [0, 0, 0, 0.25, 1, 1, 1] },
      points: [p(-4, 4), p(-3, 4, 2), p(2, 4, 3), p(4, 4)],
    },
    {
      u: { degree: 3, knots: [10, 10, 10, 10, 13, 14, 14, 14, 14] },
      points: [p(-4, 8), p(-3, 8, 1), p(0, 8, 2), p(3, 8, 1), p(4, 8)],
    },
    line(12, -1),
  ]
  const s = q.skinSurface(profiles)
  assert.equal(s.u.degree, 3)
  assert.deepEqual(s.u.knots, [-2, -2, -2, -2, -0.5, -0.5, 2.5, 4, 4, 4, 4])
  checkRows(s, profiles, [0, 1 / 3, 2 / 3, 1])
  openStep(s)
})

test('rational skin with independent projective scales preserves quarter circles between stations', () => {
  const stations = [0, 1, 2, 3, 4]
  const radius = (v: number) => 4 + (v - 2) ** 2
  const rows = stations.map((v, i) => arc(v, radius(v), [3, 2, 8, 0.25, 6][i]))
  const s = q.skinSurface(rows, stations, 2)
  assert.equal(s.v.degree, 2)
  assert.ok(s.weights?.every((w) => w > 0))
  checkRows(s, rows, stations)
  for (const v of [0.7, 1.8, 2.7, 3.9]) {
    const a = q.surface(s, 0.61, v).point
    assert.ok(Math.abs(Math.hypot(a.x, a.y) - radius(v)) < 1e-9)
    assert.ok(Math.abs(a.z - v) < 1e-9)
  }
  assert.match(openStep(s), /RATIONAL_B_SPLINE_SURFACE/)
})

test('bad stations, repeated profiles and invalid solved weights are refused independently', () => {
  const profiles = [line(0), line(1), line(2)]
  for (const stations of [
    [0, 1],
    [0, 0, 1],
    [0, 1, 0],
    [0, 1e-14, 1],
    [0, Infinity, 1],
  ]) {
    assert.throws(() => q.skinSurface(profiles, stations), /Invalid/)
  }
  assert.throws(() => q.skinSurface([line(0)]), /Invalid/)
  assert.throws(() => q.skinSurface([line(0), line(1), line(1), line(4)]), /Invalid/)
  assert.throws(() => q.skinSurface([line(0), { ...line(1), weights: [1, 0.1] }, line(2)]), /Invalid/)
  assert.throws(() => q.skinSurface(profiles, undefined, 3), /Invalid/)
  assert.throws(() => q.skinSurface(profiles, undefined, 1.5), /Invalid/)
  assert.throws(
    () => q.skinSurface([...profiles, { ...line(3), u: { degree: 1, knots: [-1, 0, 1, 2] } }]),
    /Invalid/,
  )
  const s = q.skinSurface(profiles)
  assert.equal(s.v.degree, 2)
  same(q.surface(s, 0.5, 0.6).point, p(0, 1.2))
})

test('a rational loft interpolates independently refined curves and nonuniform heights', () => {
  const profiles = [
    arc(0, 12),
    q.elevateDegree(q.insertKnot(arc(4, 8), 'u', 0.2), 'u'),
    q.insertKnot(arc(13, 10), 'u', 0.65),
    arc(20, 16),
  ]
  const s = q.skinSurface(profiles, [0, 4, 13, 20])
  checkRows(s, profiles, [0, 4, 13, 20])
  assert.match(openStep(s), /RATIONAL_B_SPLINE_SURFACE/)
  const point = q.surface(s, 0.5, 4).point
  same(point, p(8 * Math.SQRT1_2, 8 * Math.SQRT1_2, 4))
})

test('two sections, 64 stations and translated sections preserve small changes', () => {
  const pair = q.skinSurface([line(-1), line(1)])
  assert.equal(pair.v.degree, 1)
  same(q.surface(pair, 0.5, 0.875).point, p(0, 0.75))
  const rows = Array.from({ length: 64 }, (_, i) => line(9e7 + i, (i * i) / 64))
  const stations = rows.map((_, i) => i + 10000)
  const s = q.skinSurface(rows, stations)
  same(q.surface(s, 0.875, 10053.5).point, p(3, 9e7 + 53.5, 53.5 ** 2 / 64), 3e-8)
  assert.throws(() => q.skinSurface([...rows, line(9e7 + 64)]), /Invalid/)
  assert.throws(() => q.skinSurface([line(0), line(1), line(2)], [0, 1e-10, 1e8]), /Invalid/)
})

test('a union that would exceed 256 controls fails without truncating the profiles', () => {
  const rib = (delta: number, y: number): Curve => ({
    u: { degree: 1, knots: [0, 0, ...Array.from({ length: 128 }, (_, i) => (i + delta) / 129), 1, 1] },
    points: Array.from({ length: 130 }, (_, i) => p(i, y)),
  })
  assert.throws(() => q.skinSurface([rib(0.2, 1), rib(0.8, 2)]), /Invalid/)
  const s = q.skinSurface([rib(0.2, 1), rib(0.2, 2)])
  assert.equal(s.points.length, 260)
})

test('a common global weight scale retains very small positive projective ratios', () => {
  const rows = [0, 1, 2].map((z) => ({ ...arc(z, 3), weights: [2, 1e-8, 2] }))
  const s = q.skinSurface(rows)
  assert.ok(s.weights?.every((w) => w >= 1e-8 && w <= 1e8))
  checkRows(s, rows, [0, 0.5, 1])
  same(q.surface(s, 0.5, 0.72).point, q.curve({ ...arc(1.44, 3), weights: [2, 1e-8, 2] }, 0.5).point)
})
