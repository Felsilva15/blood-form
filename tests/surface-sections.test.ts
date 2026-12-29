import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type XYZ, type Surface, type Plane } from '../src/queries.ts'
const q = await startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0): XYZ => ({ x, y, z })
const z = p(0, 0, 1),
  o = p(0, 0)
const plane = (height: number): Plane => ({ kind: 'plane', axis: z, origin: p(0, 0, height) })
const linear = { degree: 1, knots: [0, 0, 1, 1] }
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const square: Surface = { u: linear, v: linear, points: [p(-1, -1), p(1, -1), p(-1, 1), p(1, 1)] }
const bowl: Surface = {
  u: quad,
  v: quad,
  points: [
    p(-1, -1, 2),
    p(0, -1),
    p(1, -1, 2),
    p(-1, 0),
    p(0, 0, -2),
    p(1, 0),
    p(-1, 1, 2),
    p(0, 1),
    p(1, 1, 2),
  ],
}
function near(x: number, y: number) {
  assert(Math.abs(x - y) < 1e-8, x + ' vs ' + y)
}
test('A plane crossing a square at corners returns one continuous diagonal in parameter and world space', () => {
  const paths = q.surfacePlane(square, { kind: 'plane', origin: o, axis: p(1, -1) }, 16)
  assert.equal(paths.length, 1)
  const line = paths[0]
  assert(!line.closed)
  assert(line.samples.length >= 17)
  near(Math.abs(line.samples.at(-1)!.point.x - line.samples[0].point.x), 2)
  for (const { point, u, v } of line.samples) {
    near(point.x, point.y)
    near(u, v)
    near(point.x, 2 * u - 1)
  }
})
test('The interior level set of a paraboloid is a closed circle even when every patch corner is above it', () => {
  for (const h of [0.25, 0.13, 0.0001]) {
    const paths = q.surfacePlane(bowl, plane(h), 24)
    assert.equal(paths.length, 1)
    assert(paths[0].closed)
    const a = paths[0].samples
    assert(a.length > 3)
    near(a[0].point.x, a.at(-1)!.point.x)
    near(a[0].point.y, a.at(-1)!.point.y)
    for (const { point, u, v } of a) {
      near(point.x ** 2 + point.y ** 2, h)
      near(point.z, h)
      near(q.surface(bowl, u, v).point.z, h)
    }
  }
})
test('Two disjoint branches survive knot insertion on the cutting line and a rescaled domain', () => {
  const patch = q.extrudeSurface(
    { u: { degree: 2, knots: [2, 2, 2, 6, 6, 6] }, points: [p(-1, 0, 1), p(0, 0, -1), p(1, 0, 1)] },
    p(0, 2),
  )
  const refined = q.insertKnot(q.insertKnot(patch, 'u', 3), 'v', 0.45)
  const paths = q.surfacePlane(refined, plane(0.25), 12)
  assert.equal(paths.length, 2)
  assert(paths[0].samples[0].point.x * paths[1].samples[0].point.x < 0)
  for (const path of paths) {
    assert(!path.closed)
    const a = path.samples
    near(Math.abs(a[0].point.y - a.at(-1)!.point.y), 2)
    for (const { point, u } of a) {
      near(Math.abs(point.x), 0.5)
      near(Math.abs(u - 4), 1)
    }
  }
})
test('The seam on a rational cylinder closes a planar section while a miss stays empty', () => {
  const cylinder = q.revolveSurface(
    { u: linear, points: [p(2, 0), p(2, 0, 10)] },
    { origin: o, direction: z },
  )
  const paths = q.surfacePlane(cylinder, plane(3.1), 32)
  assert.equal(paths.length, 1)
  assert(paths[0].closed)
  for (const { point } of paths[0].samples) {
    near(point.x ** 2 + point.y ** 2, 4)
    near(point.z, 3.1)
  }
  assert.deepEqual(q.surfacePlane(cylinder, plane(-1)), [])
})
test('Coincidence, tangency, branching and invalid arguments fail without returning a partial section', () => {
  const saddle: Surface = {
    u: linear,
    v: linear,
    points: [p(-1, -1, 1), p(1, -1, -1), p(-1, 1, -1), p(1, 1, 1)],
  }
  assert.throws(() => q.surfacePlane(square, plane(0)))
  assert.throws(() => q.surfacePlane(bowl, plane(0)))
  assert.throws(() => q.surfacePlane(saddle, plane(0)))
  assert.throws(() => q.surfacePlane(square, { kind: 'plane', axis: o, origin: o }))
  assert.throws(() => q.surfacePlane(square, plane(1), 0))
  assert.throws(() => q.surfacePlane(square, plane(1), 257))
})

test('An unresolvable parameter span fails cleanly, and a later cut still succeeds', () => {
  const short = { ...square, v: { degree: 1, knots: [0, 0, 1e-12, 1e-12] } }
  const side: Plane = { kind: 'plane', axis: p(1, 0), origin: o }
  assert.throws(() => q.surfacePlane(short, side, 8), /unsupported geometry query/)
  assert.equal(q.surfacePlane(square, side, 8).length, 1)
})

test('A supporting plane touching two isolated corners never creates a false connecting chord', () => {
  const arch = q.extrudeSurface({ u: quad, points: [p(-1, 0), p(0, 0, 1), p(1, 0)] }, p(0, 1, 1))
  assert.throws(() => q.surfacePlane(arch, plane(0), 1))
})
