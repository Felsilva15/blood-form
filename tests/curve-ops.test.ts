import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type Curve, type Surface, type XYZ } from '../src/queries.ts'
const q = await startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const arc: Curve = {
  u: { degree: 2, knots: [0, 0, 0, 1, 1, 1] },
  points: [p(1, 0), p(1, 1), p(0, 1)],
  weights: [1, Math.SQRT1_2, 1],
}
const barrel: Surface = {
  u: arc.u,
  v: { degree: 1, knots: [1, 1, 3, 3] },
  points: [...arc.points, p(1, 0, 6), p(1, 1, 6), p(0, 1, 6)],
  weights: [1, Math.SQRT1_2, 1, 1, Math.SQRT1_2, 1],
}
const multi: Curve = {
  u: { degree: 3, knots: [-1, -1, -1, -1, 0, 0.25, 0.25, 1, 1, 1, 1] },
  points: [p(0, 0), p(2, 3), p(4, -2), p(5, 0), p(6, 1), p(8, 4), p(9, 0)],
  weights: [1, 0.8, 1, 2, 0.5, 1, 1],
}
function near(x: number, y: number, tolerance = 1e-9) {
  assert(Math.abs(x - y) < tolerance, `${x} vs ${y}`)
}
function same(a: XYZ, b: XYZ) {
  near(a.x, b.x)
  near(a.y, b.y)
  near(a.z, b.z)
}
function compare(c: Curve, d: Curve, a: number, b: number) {
  for (let i = 0; i <= 30; i++) {
    const t = i === 30 ? b : a + ((b - a) * i) / 30
    same(q.curve(c, t).point, q.curve(d, t).point)
    same(q.curve(c, t).du, q.curve(d, t).du)
  }
}
function comparePatch(s: Surface, t: Surface, u0 = 0, u1 = 1, v0 = 1, v1 = 3) {
  for (const u of [u0, (u0 + u1) / 2, u1])
    for (const v of [v0, (v0 + v1) / 2, v1]) {
      const a = q.surface(s, u, v),
        b = q.surface(t, u, v)
      same(a.point, b.point)
      same(a.du, b.du)
      same(a.dv, b.dv)
      same(a.normal, b.normal)
    }
}
test('Knot insertion preserves rational positions and derivatives across repeated and nonuniform spans', () => {
  const curve = q.insertKnot(arc, 'u', 0.5)
  assert.deepEqual(curve.u.knots, [0, 0, 0, 0.5, 1, 1, 1])
  near(curve.weights![1], (1 + Math.SQRT1_2) / 2)
  same(curve.points[1], p(1, Math.SQRT2 - 1))
  compare(arc, curve, 0, 1)
  compare(multi, q.insertKnot(multi, 'u', 0.25), -1, 1)
  comparePatch(barrel, q.insertKnot(barrel, 'v', 1.5))
  comparePatch(barrel, q.insertKnot(barrel, 'u', 0.2))
})
test('Split yields clamped boundaries sharing the original seam and parameter units', () => {
  const [left, right] = q.splitSpline(multi, 'u', 0.25)
  compare(multi, left, -1, 0.25)
  compare(multi, right, 0.25, 1)
  assert.deepEqual(left.points.at(-1), right.points[0])
  assert.deepEqual(left.u.knots.slice(-4), [0.25, 0.25, 0.25, 0.25])
  assert.throws(() => q.curve(left, 0.26))
  const [a, b] = q.splitSpline(barrel, 'v', 2)
  comparePatch(barrel, a, 0, 1, 1, 2)
  comparePatch(barrel, b, 0, 1, 2, 3)
  const [c, d] = q.splitSpline(barrel, 'u', 0.35)
  comparePatch(barrel, c, 0, 0.35)
  comparePatch(barrel, d, 0.35, 1)
})
test('Homogeneous degree elevation preserves rational curves and both patch directions', () => {
  const cubic = q.elevateDegree(arc, 'u')
  assert.equal(cubic.u.degree, 3)
  assert.equal(cubic.points.length, 4)
  near(cubic.weights![1], (1 + Math.SQRT2) / 3)
  compare(arc, cubic, 0, 1)
  compare(multi, q.elevateDegree(multi, 'u'), -1, 1)
  const t = q.elevateDegree(q.elevateDegree(barrel, 'u'), 'v')
  assert.equal(t.u.degree, 3)
  assert.equal(t.v.degree, 2)
  comparePatch(barrel, t)
})
test('Parameter reversal reflects knots and reverses tangents and surface orientation', () => {
  const flipped = q.reverseSpline(multi, 'u')
  same(q.curve(flipped, 0.3).point, q.curve(multi, -0.3).point)
  compare(multi, q.reverseSpline(flipped, 'u'), -1, 1)
  const v = q.reverseSpline(barrel, 'v')
  same(q.surface(v, 0, 1.5).point, p(1, 0, 4.5))
  same(q.surface(v, 0, 1.5).normal, p(-1, 0, 0))
})
test('Exact isocurves retain rational geometry and non-normalized parameter domains', () => {
  const section = q.isoCurve(barrel, 'v', 2)
  const path = q.isoCurve(barrel, 'u', 0.5)
  for (const u of [0, 0.25, 0.5, 1]) same(q.curve(section, u).point, q.surface(barrel, u, 2).point)
  for (const v of [1, 2, 3]) same(q.curve(path, v).point, q.surface(barrel, 0.5, v).point)
})
test('Rational second derivatives recover the circle and cylinder curvatures', () => {
  for (const u of [0, 0.25, 0.5, 0.75, 1]) {
    const c = q.curveCurvature(arc, u)
    near(c.curvature, 1)
    const s = q.surfaceCurvature(barrel, u, 2)
    same(c.duu, s.duu)
    same(s.duv, p(0, 0))
    same(s.dvv, p(0, 0))
    near(s.gaussian, 0)
    near(s.mean, -0.5)
  }
  const saddle: Surface = {
    u: { degree: 1, knots: [0, 0, 1, 1] },
    v: { degree: 1, knots: [0, 0, 1, 1] },
    points: [p(-1, -1, 1), p(1, -1, -1), p(-1, 1, -1), p(1, 1, 1)],
  }
  const point = q.surfaceCurvature(saddle, 0.5, 0.5)
  near(point.gaussian, -1)
  near(point.mean, 0)
  same(point.duv, p(0, 0, 4))
})
test('Projection searches every span and clamps to endpoints', () => {
  const foot = q.projectCurve(arc, p(2, 2, 3))
  near(foot.t, 0.5)
  same(foot.point, p(Math.SQRT1_2, Math.SQRT1_2))
  near(foot.distance, Math.hypot(2 * Math.SQRT2 - 1, 3))
  near(q.projectCurve(arc, p(0, -5)).t, 0)
  const target = q.curve(multi, 0.8).point
  const hit = q.projectCurve(multi, target)
  near(hit.t, 0.8)
  near(hit.distance, 0)
})
test('Edits reject endpoint insertion, excess multiplicity, degenerate derivatives and invalid domains', () => {
  assert.throws(() => q.insertKnot(arc, 'v', 0.5))
  for (const t of [0, 1, -1, Infinity]) assert.throws(() => q.splitSpline(arc, 'u', t))
  assert.throws(() => q.insertKnot(q.insertKnot(multi, 'u', 0.25), 'u', 0.25))
  assert.throws(() => q.isoCurve(barrel, 'v', 0.5))
  assert.throws(() => q.curveCurvature({ ...arc, points: [p(1, 0), p(1, 0), p(1, 0)] }, 0.5))
  assert.throws(() => q.projectCurve(arc, p(NaN, 0)))
})

test('Knot removal is reversible and refuses a change to an essential control', () => {
  for (const t of [-0.99, -0.2, 0, 0.25, 0.9]) {
    const refined = q.insertKnot(multi, 'u', t)
    const coarser = q.removeKnot(refined, 'u', t)
    assert.deepEqual(coarser.u, multi.u)
    compare(multi, coarser, -1, 1)
  }
  const band = q.insertKnot(barrel, 'v', 2)
  comparePatch(barrel, q.removeKnot(band, 'v', 2))
  band.points[3].x += 0.25
  assert.throws(() => q.removeKnot(band, 'v', 2))
  assert.throws(() => q.removeKnot(multi, 'u', 0))
  assert.throws(() => q.removeKnot(multi, 'u', 0.75))
})
test('Degree elevation preserves nominal continuity by increasing each multiplicity once', () => {
  const raised = q.elevateDegree(multi, 'u')
  assert.deepEqual(raised.u.knots, [-1, -1, -1, -1, -1, 0, 0, 0.25, 0.25, 0.25, 1, 1, 1, 1, 1])
})

test('High-degree rational elevation preserves the shape when seam reduction is ill-conditioned', () => {
  const d = 11
  const knots = [...Array(d + 1).fill(0), 0.25, 0.5, 0.75, ...Array(d + 1).fill(1)]
  const points = Array.from({ length: d + 4 }, (_, i) => p(i, Math.cos(i), Math.sin(i)))
  const weights = points.map((_, i) => 0.9 + 0.2 * Math.sin(i))
  const c = { u: { degree: d, knots }, points, weights }
  const raised = q.elevateDegree(c, 'u')
  compare(c, raised, 0, 1)
  assert.equal(raised.u.degree, 12)
  assert.throws(() => q.elevateDegree(raised, 'u'))
})

test('Seeded patch projection finds local minima, clamps at outer edges and rejects singular stations', () => {
  const hit = q.projectSurface(barrel, p(2, 2, 3), { u: 0.12, v: 2.8 })
  near(hit.u, 0.5)
  near(hit.v, 2)
  same(hit.point, p(Math.SQRT1_2, Math.SQRT1_2, 3))
  near(hit.distance, Math.SQRT2 * 2 - 1)
  const edge = q.projectSurface(barrel, p(-1, 2, 9), { u: 0.8, v: 2.2 })
  same(edge.point, p(0, 1, 6))
  near(edge.distance, Math.sqrt(11))
  assert.throws(() => q.projectSurface(barrel, p(0, 0, 3), { u: 0.4, v: 2 }))
  assert.throws(() => q.projectSurface(barrel, p(2, 2, 3), { u: -1, v: 2 }))
})
