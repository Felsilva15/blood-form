import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startQueries, type Curve, type XYZ } from '../src/queries.ts'
const q = await startQueries(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0): XYZ => ({ x, y, z })
const linear = { degree: 1, knots: [0, 0, 1, 1] }
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const section: Curve = { u: quad, points: [p(2, 0), p(2, 2), p(0, 2)], weights: [1, Math.SQRT1_2, 1] }
const elbow: Curve = { u: quad, points: [p(12, 0), p(12, 12), p(0, 12)], weights: [1, Math.SQRT1_2, 1] }
const spine: Curve = {
  u: { degree: 3, knots: [2, 2, 2, 2, 8, 8, 8, 8] },
  points: [p(0, 0), p(0, 0, 10), p(10, 0, 20), p(10, 8, 30)],
}
const x = p(1, 0)
function same(a: XYZ, b: XYZ, tol = 1e-8) {
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < tol, JSON.stringify({ a, b }))
}
test('a straight nonuniform rational rail preserves its exact parameterization', () => {
  const rail = { u: quad, points: [p(4, -3, 0), p(4, -3, 2), p(4, -3, 20)], weights: [1, 0.8, 2] }
  const { surface, mode } = q.sweepSurface(section, rail, p(1, 0, 2))
  assert.equal(mode, 'straight')
  assert.deepEqual(surface.v, rail.u)
  for (const v of [0, 0.15, 0.72, 1]) same(q.surface(surface, 0, v).point, p(6, -3, q.curve(rail, v).point.z))
  assert.ok(q.surfaceStep(surface))
})
test('circular sweep returns exact toroidal angles at arbitrary parameters', () => {
  const { surface, mode } = q.sweepSurface(section, elbow, x)
  assert.equal(mode, 'circular')
  assert.deepEqual(surface.v, elbow.u)
  for (const u of [0, 0.23, 0.8, 1])
    for (const v of [0, 0.37, 0.55, 1]) {
      const c = q.curve(section, u).point,
        r = q.curve(elbow, v).point
      same(q.surface(surface, u, v).point, p(r.x * (1 + c.x / 12), r.y * (1 + c.x / 12), -c.y))
    }
  const file = q.surfaceStep(surface)
  assert.ok(file)
  assert.match(new TextDecoder().decode(file), /RATIONAL_B_SPLINE_SURFACE/)
})
test('spatial sweeps preserve radius and tangent orthogonality at the supplied stations', () => {
  const t = [2, 3, 4.5, 5, 6, 7, 8]
  const { surface, mode } = q.sweepSurface(section, spine, x, t)
  assert.equal(mode, 'interpolated')
  assert.equal(surface.v.degree, 3)
  for (const v of t) {
    const { point: a, du } = q.curve(spine, v)
    for (const u of [0, 0.37, 1]) {
      const b = q.surface(surface, u, v).point
      const dx = b.x - a.x,
        dy = b.y - a.y,
        dz = b.z - a.z
      assert.ok(Math.abs(Math.hypot(dx, dy, dz) - 2) < 1e-9)
      assert.ok(Math.abs(dx * du.x + dy * du.y + dz * du.z) < 1e-8)
    }
  }
  assert.ok(q.surfaceStep(surface))
})
test('invalid frames, folded rails, interior corners and missed endpoints reject cleanly', () => {
  const bad: Curve[] = [
    { u: quad, points: [p(0, 0), p(0, 1), p(0, 0)] },
    { u: quad, points: [p(0, 0), p(0, 0), p(0, 1)] },
    { u: { degree: 1, knots: [0, 0, 0.5, 1, 1] }, points: [p(0, 0), p(0, 1), p(1, 1)] },
  ]
  for (const r of bad) assert.throws(() => q.sweepSurface(section, r, x), /Invalid/)
  for (const d of [p(0, 0), p(0, 0, -1)]) assert.throws(() => q.sweepSurface(section, spine, d), /Invalid/)
  for (const stations of [
    [2, 5, 7],
    [2, 2, 8],
    [3, 5, 8],
    [2, 9, 8],
  ])
    assert.throws(() => q.sweepSurface(section, spine, x, stations), /Invalid/)
  assert.throws(() => q.sweepSurface({ u: linear, points: [p(0, 0), p(1, 0, 3)] }, spine, x), /Invalid/)
  assert.throws(() => q.sweepSurface({ u: linear, points: [p(0, 0), p(-13, 0)] }, elbow, x), /Invalid/)
  assert.ok(q.sweepSurface(section, spine, x).surface)
})
test('joined rational quarter arcs sweep an exact half turn without changing the knot spacing', () => {
  const rail: Curve = {
    u: { degree: 2, knots: [-2, -2, -2, 0.45, 0.45, 1, 1, 1] },
    points: [...elbow.points, p(-12, 12), p(-12, 0)],
    weights: [1, Math.SQRT1_2, 1, Math.SQRT1_2, 1],
  }
  const { surface, mode } = q.sweepSurface(section, rail, x)
  assert.equal(mode, 'circular')
  assert.deepEqual(surface.v, rail.u)
  for (const v of [-2, -0.99, 0.44, 0.45, 0.72, 1]) {
    const r = q.curve(rail, v).point
    same(q.surface(surface, 0, v).point, p((r.x * 14) / 12, (r.y * 14) / 12))
    same(q.surface(surface, 1, v).point, p(r.x, r.y, -2))
  }
  assert.ok(q.surfaceStep(surface))
  assert.throws(
    () => q.sweepSurface(section, { ...rail, points: [...rail.points.slice(0, 4), p(-10, 0)] }, x),
    /Invalid/,
  )
})
test('a planar spine transports the binormal without roll and interpolates the tangent plane at each station', () => {
  const rail = { u: quad, points: [p(0, 0), p(0, 5), p(10, 10)] }
  const stations = [0, 0.1, 0.2, 0.5, 0.7, 0.9, 1]
  const { surface, mode } = q.sweepSurface(section, rail, p(0, 0, 1), stations)
  assert.equal(mode, 'interpolated')
  for (const v of stations) {
    const r = q.curve(rail, v)
    same(q.surface(surface, 0, v).point, p(r.point.x, r.point.y, 2))
    const len = Math.hypot(r.du.x, r.du.y)
    same(q.surface(surface, 1, v).point, p(r.point.x + (2 * r.du.y) / len, r.point.y - (2 * r.du.x) / len))
  }
})

test('general rational rail uses an interpolated sheet between stations and improves under refinement', () => {
  const rail = { ...spine, weights: [1, 0.9, 1.15, 1] }
  const local = { u: linear, points: [p(0, 0), p(1, 0)] }
  function error(n: number) {
    const stations = Array.from({ length: n + 1 }, (_, i) => 2 + (6 * i) / n)
    const { surface, mode } = q.sweepSurface(local, rail, x, stations)
    assert.equal(mode, 'interpolated')
    for (const t of stations) same(q.surface(surface, 0, t).point, q.curve(rail, t).point)
    let worst = 0
    for (let j = 0; j <= 80; j++) {
      const t = 2 + (6 * j) / 80
      const a = q.surface(surface, 0, t).point
      const b = q.curve(rail, t).point
      worst = Math.max(worst, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))
    }
    return worst
  }
  const coarse = error(5),
    fine = error(20)
  assert.ok(coarse > 1e-6 && fine < coarse / 10, JSON.stringify({ coarse, fine }))
})
