import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type XYZ, type Curve } from '../src/queries.ts'

const q = await startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0): XYZ => ({ x, y, z })
const o = p(0, 0),
  x = p(1, 0),
  z = p(0, 0, 1)
const linear = { degree: 1, knots: [0, 0, 1, 1] }
const quadratic = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const line = (a: XYZ, b: XYZ): Curve => ({ u: linear, points: [a, b] })
const arc: Curve = { u: quadratic, points: [x, p(1, 1), p(0, 1)], weights: [1, Math.SQRT1_2, 1] }
const arch: Curve = { u: quadratic, points: [o, p(2, 0, 3), p(4, 0)] }
const back = line(p(0, 3), p(4, 3))
const left = line(o, p(0, 3))
const right = line(p(4, 0), p(4, 3))
const axis = { origin: o, direction: z }
const profile = line(p(2, 0), p(2, 0, 5))

function near(a: number, b: number, tol = 1e-9) {
  assert(Math.abs(a - b) < tol, `${a} vs ${b}`)
}
function same(a: XYZ, b: XYZ) {
  near(a.x, b.x)
  near(a.y, b.y)
  near(a.z, b.z)
}

test('Ruled patches harmonize unequal degrees and knot vectors while keeping both edge curves', () => {
  const a = q.insertKnot(arch, 'u', 0.25)
  const b = q.insertKnot(back, 'u', 0.75)
  const ruled = q.ruledSurface(a, b)
  assert.equal(ruled.u.degree, 2)
  for (const t of [0, 0.125, 0.25, 0.5, 0.75, 0.95, 1]) {
    same(q.surface(ruled, t, 0).point, q.curve(a, t).point)
    same(q.surface(ruled, t, 1).point, q.curve(b, t).point)
  }
  same(q.surface(ruled, 0.5, 0.5).point, p(2, 1.5, 0.75))
})

test('Coons patches interpolate every boundary and retain clamped rational weights', () => {
  const side: Curve = { u: quadratic, points: [o, p(0, 1.5, -2), p(0, 3)] }
  const patch = q.coonsSurface(arch, back, side, right)
  for (const t of [0, 0.21, 0.5, 0.82, 1]) {
    same(q.surface(patch, t, 0).point, q.curve(arch, t).point)
    same(q.surface(patch, t, 1).point, q.curve(back, t).point)
    same(q.surface(patch, 0, t).point, q.curve(side, t).point)
    same(q.surface(patch, 1, t).point, q.curve(right, t).point)
  }
  same(q.surface(patch, 0.5, 0.5).point, p(2, 1.5, 0.25))
  const roof = { ...arch, weights: [1, 0.5, 1] }
  const weighted = q.coonsSurface(roof, back, left, right)
  same(q.surface(weighted, 0.5, 0).point, q.curve(roof, 0.5).point)
})

test('A rational revolution retains radius at arbitrary parameters with a closed seam and oriented partial turns', () => {
  const tube = q.revolveSurface(profile, axis)
  assert.equal(tube.v.degree, 2)
  for (const t of [0, 0.08, 0.2, 0.25, 0.42, 0.5, 0.625, 0.85, 1]) {
    const m = q.surface(tube, 0.35, t)
    near(m.point.x ** 2 + m.point.y ** 2, 4)
    near(m.point.z, 1.75)
  }
  same(q.surface(tube, 0.25, 0).point, q.surface(tube, 0.25, 1).point)
  const turn = q.revolveSurface(profile, { origin: p(1, 0), direction: p(0, 0, 5) }, -90)
  same(q.surface(turn, 0.5, 1).point, p(1, -1, 2.5))
  const skew = q.revolveSurface(line(p(1, 2), p(1, 6)), { origin: o, direction: p(0, 1) }, 90)
  same(q.surface(skew, 0.5, 1).point, p(0, 4, -1))
})

test('Extrusions and translating sweeps retain independent rational profile and rail coordinates', () => {
  const extruded = q.extrudeSurface(arc, p(2, -3, 4))
  same(q.surface(extruded, 0.5, 0.75).point, p(Math.SQRT1_2 + 1.5, Math.SQRT1_2 - 2.25, 3))
  const rail: Curve = { u: quadratic, points: [p(4, 3, 2), p(6, 3, 4), p(4, 3, 6)], weights: [1, 0.5, 1] }
  const swept = q.translationSurface(arc, rail)
  same(q.surface(swept, 0.5, 0).point, q.curve(arc, 0.5).point)
  same(q.surface(swept, 0.5, 0.5).point, p(Math.SQRT1_2 + 2 / 3, Math.SQRT1_2, 2))
  same(q.surface(swept, 0.4, 0.3).dv, q.curve(rail, 0.3).du)
})

test('Normal offset derivatives scale a cylindrical isocurve and reject a collapsed radius', () => {
  const patch = q.extrudeSurface(arc, p(0, 0, 2))
  const at = q.offsetSurface(patch, 0.5, 0.5, 0.5)
  same(at.point, p(1.5 * Math.SQRT1_2, 1.5 * Math.SQRT1_2, 1))
  same(at.normal, p(Math.SQRT1_2, Math.SQRT1_2))
  near(at.du.x, q.surface(patch, 0.5, 0.5).du.x * 1.5)
  same(at.dv, p(0, 0, 2))
  const mesh = q.offsetSurfaceMesh(patch, 15, 6, 0.5)
  assert.equal(mesh.triVerts.length, 15 * 6 * 6)
  const v = mesh.vertProperties
  for (let i = 0; i < v.length; i += 3) near(v[i] ** 2 + v[i + 1] ** 2, 2.25)
  assert.throws(() => q.offsetSurface(patch, 0.5, 0.5, -1))
  assert.throws(() => q.offsetSurfaceMesh(patch, 5, 5, -1))
})

test('Construction rejects gapped boundaries, zero axes, singular generators and malformed requests', () => {
  assert.throws(() => q.coonsSurface(arch, back, left, line(p(4, 0), p(4.1, 3))))
  assert.throws(() => q.revolveSurface(profile, { origin: o, direction: o }, 90))
  assert.throws(() => q.revolveSurface(profile, axis, 0))
  assert.throws(() => q.revolveSurface(profile, axis, 370))
  assert.throws(() => q.revolveSurface(line(o, z), axis, 90))
  assert.throws(() => q.extrudeSurface(line(o, x), x))
  assert.throws(() => q.ruledSurface(arch, arch))
  assert.throws(() => q.translationSurface(line(o, x), line(x, o)))
})

test('curve mesh retains interior knots and every crossing, even with non-unit input domains', () => {
  const front = line(o, p(4, 0))
  const mid = q.insertKnot({ u: quadratic, points: [p(0, 1.5), p(2, 1.5, 3), p(4, 1.5)] }, 'u', 0.22)
  const center = { u: { degree: 2, knots: [2, 2, 2, 8, 8, 8] }, points: [p(2, 0), p(2, 1.5, 3), p(2, 3)] }
  const rows = [front, mid, q.insertKnot(back, 'u', 0.8)]
  const cols = [left, center, right]
  const net = q.networkSurface([...rows, ...cols])
  for (const t of [0, 0.08, 0.22, 0.35, 0.5, 0.74, 0.99, 1]) {
    for (let i = 0; i < 3; i++) {
      same(q.surface(net, t, i / 2).point, q.curve(rows[i], t).point)
      same(q.surface(net, i / 2, t).point, q.curve(cols[i], i === 1 ? 2 + 6 * t : t).point)
    }
  }
  assert.throws(() => q.networkSurface([...rows, left, { ...center, weights: [1, 0.8, 1] }, right]))
  assert.throws(() => q.networkSurface([...rows.slice(1), ...cols]))
  const plain = q.networkSurface([
    front,
    line(p(0, 1.5), p(4, 1.5)),
    back,
    left,
    line(p(2, 0), p(2, 3)),
    right,
  ])
  same(q.surface(plain, 0.22, 0.9).point, p(0.88, 2.7))
})
