import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type Curve, type Surface, type XYZ, type Plane } from '../src/queries.ts'

const q = await startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const o = p(0, 0),
  x = p(1, 0),
  y = p(0, 1),
  z = p(0, 0, 1)
const plane = (axis: XYZ, origin = o): Plane => ({ kind: 'plane', origin, axis })
const sphere = (origin: XYZ, radius: number) => ({ kind: 'sphere', origin, radius }) as const
const cylinder = (origin: XYZ, axis: XYZ, radius: number) =>
  ({ kind: 'cylinder', origin, axis, radius }) as const
const quarter: Curve = {
  u: { degree: 2, knots: [0, 0, 0, 1, 1, 1] },
  points: [x, p(1, 1), y],
  weights: [1, Math.SQRT1_2, 1],
}
const barrel: Surface = {
  u: quarter.u,
  v: { degree: 1, knots: [1, 1, 3, 3] },
  points: [...quarter.points, p(1, 0, 6), p(1, 1, 6), p(0, 1, 6)],
  weights: [1, Math.SQRT1_2, 1, 1, Math.SQRT1_2, 1],
}

function near(value: number, expected: number, tol = 1e-10) {
  assert.ok(Math.abs(value - expected) < tol, `expected ${expected}, got ${value}`)
}
function same(a: XYZ, b: XYZ) {
  near(a.x, b.x)
  near(a.y, b.y)
  near(a.z, b.z)
}

test('NURBS quarter circle is exact between knots with rational first derivative', () => {
  const { point, du } = q.curve(quarter, 0.5)
  same(point, p(Math.SQRT1_2, Math.SQRT1_2))
  same(du, p(-2 / (1 + Math.SQRT1_2), 2 / (1 + Math.SQRT1_2)))
  same(q.curve(quarter, 1).du, p(-Math.SQRT2, 0))
  for (const u of [0, 0.1, 0.33, 0.97, 1]) {
    const { point, du } = q.curve(quarter, u)
    near(point.x ** 2 + point.y ** 2, 1)
    near(point.x * du.x + point.y * du.y, 0)
  }
  const path = q.curveMesh(quarter, 8)
  assert.equal(path.length, 27)
  near(path[12], Math.SQRT1_2)
  near(path[25], 1)
})

test('Nonuniform piecewise spline honors knot multiplicity and derivative side', () => {
  const shape: Curve = {
    u: { degree: 2, knots: [-2, -2, -2, 0, 0, 1, 1, 1] },
    points: [p(-2, 0), p(-1, 0), o, p(0, 1), p(0, 2)],
  }
  same(q.curve(shape, -1).point, p(-1, 0))
  same(q.curve(shape, -1).du, x)
  same(q.curve(shape, 0).du, p(0, 2))
  same(q.curve(shape, 1).point, p(0, 2))
  const uniform: Curve = { u: { degree: 2, knots: [0, 1, 2, 3, 4, 5, 6] }, points: [o, x, p(2, 0), p(3, 0)] }
  same(q.curve(uniform, 2).point, p(0.5, 0))
  same(q.curve(uniform, 4).point, p(2.5, 0))
})

test('Surface frame and tessellation preserve cylindrical geometry, winding and seam adjacency', () => {
  const { point, normal, du, dv } = q.surface(barrel, 0.5, 2)
  same(point, p(Math.SQRT1_2, Math.SQRT1_2, 3))
  same(normal, p(Math.SQRT1_2, Math.SQRT1_2))
  same(du, q.curve(quarter, 0.5).du)
  same(dv, p(0, 0, 3))
  const { vertProperties: v, triVerts: t } = q.surfaceMesh(barrel, 10, 4)
  assert.equal(v.length, 165)
  assert.equal(t.length, 240)
  for (let i = 0; i < v.length; i += 3) near(v[i] ** 2 + v[i + 1] ** 2, 1)
  const edges = new Set<string>()
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3,
      b = t[i + 1] * 3,
      c = t[i + 2] * 3
    assert.ok(a < v.length && b < v.length && c < v.length)
    const nx = (v[b + 1] - v[a + 1]) * (v[c + 2] - v[a + 2]) - (v[c + 1] - v[a + 1]) * (v[b + 2] - v[a + 2])
    const ny = (v[b + 2] - v[a + 2]) * (v[c] - v[a]) - (v[c + 2] - v[a + 2]) * (v[b] - v[a])
    assert.ok(nx * v[a] + ny * v[a + 1] > 0)
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      if (!edges.delete(to + '/' + from)) edges.add(from + '/' + to)
    }
  }
  assert.equal(edges.size, 28)
})

test('Plane cuts retain cubic roots, even tangencies, endpoints and a shared knot once', () => {
  const cubic: Curve = {
    u: { degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1] },
    points: [p(0, -9), p(1, 13), p(2, -13), p(3, 9)],
  }
  // 96(t-1/4)(t-1/2)(t-3/4).
  const cuts = q.curvePlane(cubic, plane(y))
  assert.equal(cuts.points.length, 3)
  for (const [i, cut] of cuts.points.entries()) {
    near(cut.t, (i + 1) / 4)
    same(cut.point, p((3 * (i + 1)) / 4, 0))
  }
  const bend = q.curvePlane({ ...quarter, weights: [], points: [p(0, 1), p(1, -2), p(2, 4)] }, plane(y))
  assert.equal(bend.points.length, 1)
  near(bend.points[0].t, 1 / 3)
  const path: Curve = {
    u: { degree: 1, knots: [-2, -2, 0, 3, 5, 6, 6] },
    points: [o, p(1, 1), p(2, 0), p(3, -1), p(4, 0)],
  }
  assert.deepEqual(
    q.curvePlane(path, plane(y)).points.map((c) => c.t),
    [-2, 3, 6],
  )
  assert.equal(q.curvePlane(quarter, plane(z)).overlap, true)
  const arc = q.curvePlane(quarter, plane(p(1, -1)))
  assert.equal(arc.points.length, 1)
  near(arc.points[0].t, 0.5)
  same(arc.points[0].point, p(Math.SQRT1_2, Math.SQRT1_2))
  assert.deepEqual(q.curvePlane(quarter, plane(x, p(2, 0))), { overlap: false, points: [] })
})

test('Analytic lines distinguish miss, tangency, two roots and overlap in original units', () => {
  const line = { origin: p(0, 0, 3), direction: p(2, 0, 0) }
  assert.deepEqual(
    q.lineSurface(line, sphere(o, 5)).points.map((c) => c.t),
    [-2, 2],
  )
  assert.equal(q.lineSurface(line, sphere(o, 3)).points.length, 1)
  assert.equal(q.lineSurface(line, sphere(o, 2)).points.length, 0)
  assert.equal(q.lineSurface(line, plane(z, p(0, 0, 3))).overlap, true)
  assert.equal(q.lineSurface(line, plane(z)).overlap, false)
  assert.equal(q.lineSurface(line, cylinder(o, x, 3)).overlap, true)
  assert.deepEqual(
    q.lineSurface({ origin: o, direction: p(1, 0, 3) }, cylinder(o, z, 4)).points.map((c) => c.t),
    [-4, 4],
  )
})

test('Surface pairs classify lines, circles, ellipses, coincidences and unsupported quartics', () => {
  const s = sphere(o, 5)
  assert.deepEqual(q.surfacePair(s, s), { kind: 'coincident' })
  assert.deepEqual(q.surfacePair(s, sphere(p(10, 0), 5)), { kind: 'point', point: p(5, 0) })
  assert.deepEqual(q.surfacePair(s, sphere(p(1, 0), 1)), { kind: 'empty' })
  assert.deepEqual(q.surfacePair(s, sphere(p(6, 0), 5)), {
    kind: 'circle',
    center: p(3, 0),
    normal: x,
    radius: 4,
  })
  assert.deepEqual(q.surfacePair(plane(x, x), plane(y, y)), { kind: 'line', origin: p(1, 1), direction: z })
  assert.deepEqual(q.surfacePair(plane(x, x), plane(p(-2, 0), x)), { kind: 'coincident' })
  const tube = cylinder(o, z, 4)
  assert.deepEqual(q.surfacePair(tube, plane(z, z)), { kind: 'circle', center: z, normal: z, radius: 4 })
  const ellipse = q.surfacePair(tube, plane(p(0, 3, 4), z))
  assert.equal(ellipse.kind, 'ellipse')
  same(ellipse.center, z)
  same(ellipse.major, p(0, -4, 3))
  same(ellipse.minor, p(4, 0))
  assert.equal(q.surfacePair(tube, cylinder(p(3, 0), p(0, 0, -2), 4)).kind, 'lines')
  assert.throws(() => q.surfacePair(tube, cylinder(o, x, 2)))
  assert.throws(() => q.surfacePair(tube, sphere(x, 5)))
})

test('Malformed input, zero normals and collapsed grids are rejected without damaging later calls', () => {
  for (const u of [NaN, Infinity, -1, 1.01]) assert.throws(() => q.curve(quarter, u))
  for (const weights of [
    [1, 1],
    [1, -1, 1],
    [1, 0, 1],
    [1, NaN, 1],
  ])
    assert.throws(() => q.curve({ ...quarter, weights }, 0.5))
  for (const knots of [
    [0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 1, 0, 1, 1],
  ])
    assert.throws(() => q.curve({ ...quarter, u: { degree: 2, knots } }, 0.5))
  for (const steps of [1.5, 0, -1, 4294967297]) assert.throws(() => q.curveMesh(quarter, steps))
  const collapsed = { ...barrel, points: [...quarter.points, ...quarter.points] }
  assert.throws(() => q.surface(collapsed, 0.5, 2))
  assert.throws(() => q.surfaceMesh(collapsed, 4, 4))
  assert.throws(() => q.surfacePair(plane(o), sphere(o, 2)))
  assert.throws(() => q.lineSurface({ origin: o, direction: o }, sphere(o, 1)))
  assert.throws(() => q.lineSurface({ origin: o, direction: x }, cylinder(o, y, 0)))
  same(q.curve(quarter, 1).point, y)
})

test('Rational curve cuts through spheres and cylinders include tangencies, overlaps, and shared endpoints', () => {
  const cut = q.curveSurface(quarter, sphere(x, 1))
  assert.equal(cut.points.length, 1)
  same(cut.points[0].point, p(0.5, Math.sqrt(0.75)))
  const tilted = q.curveSurface(quarter, cylinder(x, p(0, 0, -3), 1))
  assert.equal(tilted.points.length, 1)
  same(tilted.points[0].point, p(0.5, Math.sqrt(0.75)))
  assert.equal(q.curveSurface(quarter, cylinder(z, z, 1)).overlap, true)
  assert.equal(q.curveSurface(quarter, sphere(o, 1)).overlap, true)
  const line = { u: { degree: 1, knots: [0, 0, 1, 1] }, points: [p(-2, 1), p(4, 1)] }
  const tangent = q.curveSurface(line, sphere(o, 1))
  assert.equal(tangent.points.length, 1)
  near(tangent.points[0].t, 1 / 3)
  same(tangent.points[0].point, y)
  assert.deepEqual(
    q.curveSurface(line, cylinder(o, y, 1)).points.map((c) => c.point.x),
    [-1, 1],
  )
  const path = {
    u: { degree: 1, knots: [-2, -2, 0, 3, 5, 6, 6] },
    points: [p(-2, 0), p(-1, 0), o, x, p(2, 0)],
  }
  assert.deepEqual(
    q.curveSurface(path, sphere(o, 1)).points.map((c) => c.t),
    [0, 5],
  )
  assert.deepEqual(
    q.curveSurface(path, sphere(o, 2)).points.map((c) => c.t),
    [-2, 6],
  )
  assert.equal(q.curveSurface(path, sphere(o, 3)).points.length, 0)
})

test('Sphere and cylinder return exact coaxial circles, empty, tangent and unsupported cases', () => {
  const tube = cylinder(o, z, 4)
  assert.deepEqual(q.surfacePair(tube, sphere(z, 5)), {
    kind: 'circles',
    centers: [p(0, 0, -2), p(0, 0, 4)],
    normal: z,
    radius: 4,
  })
  assert.deepEqual(q.surfacePair(sphere(z, 4), tube), { kind: 'circle', center: z, normal: z, radius: 4 })
  assert.deepEqual(q.surfacePair(tube, sphere(z, 3)), { kind: 'empty' })
  assert.deepEqual(q.surfacePair(tube, sphere(p(6, 0, 1), 2)), { kind: 'point', point: p(4, 0, 1) })
  assert.deepEqual(q.surfacePair(tube, sphere(p(1, 0, 1), 3)), { kind: 'point', point: p(4, 0, 1) })
  assert.deepEqual(q.surfacePair(tube, sphere(p(8, 0), 2)), { kind: 'empty' })
  assert.throws(() => q.surfacePair(tube, sphere(x, 4)))
})

test('Local curve and line solves on a rational patch return parameters and residual-checked positions', () => {
  const line = { origin: p(-2, -2, 3), direction: p(1, 1) }
  const hit = q.linePatch(line, barrel, { t: 2, u: 0.2, v: 1.8 })
  same(hit.point, p(Math.SQRT1_2, Math.SQRT1_2, 3))
  near(hit.t, 2 + Math.SQRT1_2)
  near(hit.u, 0.5)
  near(hit.v, 2)
  const flat: Surface = {
    u: { degree: 1, knots: [0, 0, 1, 1] },
    v: { degree: 1, knots: [0, 0, 1, 1] },
    points: [p(0, 0, -1), p(2, 0, -1), p(0, 0, 1), p(2, 0, 1)],
  }
  const edge = q.curvePatch(quarter, flat, { t: 0.15, u: 0.35, v: 0.25 })
  same(edge.point, x)
  near(edge.t, 0)
  near(edge.u, 0.5)
  near(edge.v, 0.5)
  const curve = { ...quarter, points: [p(1, 0, 0), p(1, 1, 2), p(0, 1, 4)] }
  const slab: Surface = { ...flat, points: [p(0, 0, 2), p(1, 0, 2), p(0, 1, 2), p(1, 1, 2)] }
  const center = q.curvePatch(curve, slab, { t: 0.25, u: 0.75, v: 0.25 })
  same(center.point, p(Math.SQRT1_2, Math.SQRT1_2, 2))
  near(center.t, 0.5)
  near(center.u, Math.SQRT1_2)
  near(center.v, Math.SQRT1_2)
  assert.throws(() => q.linePatch({ origin: p(1, 0, 1), direction: y }, barrel, { t: 0, u: 0, v: 1.5 }))
  assert.throws(() => q.linePatch({ origin: p(3, 0, 1), direction: y }, barrel, { t: 0, u: 0.1, v: 1.5 }))
  assert.throws(() => q.curvePatch(quarter, slab, { t: 0.3, u: 0.5, v: 0.5 }))
  assert.throws(() => q.curvePatch(curve, slab, { t: 2, u: 0.5, v: 0.5 }))
  assert.throws(() => q.curveMesh({ ...quarter, points: [x, x, x] }, 6))
})

test('Near-endpoint cuts survive control points many orders of magnitude apart', () => {
  const c = { u: { degree: 1, knots: [0, 0, 1, 1] }, points: [p(-1e-7, 0), p(1e7, 0)] }
  const hits = q.curvePlane(c, plane(x))
  assert.equal(hits.points.length, 1)
  same(hits.points[0].point, o)
  const far = q.curveSurface(c, sphere(o, 1))
  assert.equal(far.points.length, 1)
  same(far.points[0].point, x)
  const start = q.curveSurface({ ...c, points: [p(-1, 0), p(1e7, 0)] }, sphere(o, 1))
  assert.equal(start.points.length, 2)
  same(start.points[0].point, p(-1, 0))
  same(start.points[1].point, x)
})

test('A large span through a small sphere preserves both neighboring crossings', () => {
  const long: Curve = { u: quarter.u, points: [p(-1e6, 0), o, p(1e6, 0)] }
  const hits = q.curveSurface(long, sphere(o, 1)).points
  assert.equal(hits.length, 2)
  near(hits[0].point.x, -1, 1e-8)
  near(hits[1].point.x, 1, 1e-8)
})

test('Ring torus line query separates four crossings, double tangencies and axial misses', () => {
  const torus = { origin: o, axis: p(0, 0, 2), major: 5, minor: 2 }
  const through = q.lineTorus({ origin: p(-9, 0), direction: p(2, 0) }, torus)
  assert.equal(through.points.length, 4)
  for (const [index, t] of [1, 3, 6, 8].entries()) {
    near(through.points[index].t, t)
    same(through.points[index].point, p(2 * t - 9, 0))
  }
  const top = q.lineTorus({ origin: p(0, 0, 2), direction: x }, torus)
  assert.equal(top.points.length, 2)
  near(top.points[0].t, -5)
  near(top.points[1].t, 5)
  const inner = q.lineTorus({ origin: p(0, 3), direction: x }, torus)
  assert.equal(inner.points.length, 3)
  near(inner.points[1].t, 0)
  const outer = q.lineTorus({ origin: p(0, 7), direction: x }, torus)
  assert.equal(outer.points.length, 1)
  near(outer.points[0].t, 0)
  assert.deepEqual(q.lineTorus({ origin: o, direction: z }, torus).points, [])
  const axial = q.lineTorus({ origin: p(5, 0), direction: z }, torus)
  assert.equal(axial.points.length, 2)
  near(axial.points[0].t, -2)
  near(axial.points[1].t, 2)
  const oblique = q.lineTorus(
    { origin: p(11, 4, 7), direction: p(1, 0, 1) },
    { ...torus, origin: p(8, 4, 7) },
  )
  assert.equal(oblique.points.length, 2)
  near(oblique.points[0].t, 0)
  near(oblique.points[1].t, 2)
  assert.throws(() => q.lineTorus({ origin: o, direction: x }, { ...torus, minor: 5 }))
  assert.throws(() => q.lineTorus({ origin: o, direction: o }, torus))
})
