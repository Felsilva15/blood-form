import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type Surface, type SurfaceIntersectionSeed, type XYZ } from '../src/queries.ts'

const q = await startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0): XYZ => ({ x, y, z })
const linear = { degree: 1, knots: [0, 0, 1, 1] }
const quadratic = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const seed = (u: number, v: number, s = u, t = v): SurfaceIntersectionSeed => ({
  a: { u, v },
  b: { u: s, v: t },
})
const flat = (z = 0): Surface => ({
  u: linear,
  v: linear,
  points: [p(-1, -1, z), p(1, -1, z), p(-1, 1, z), p(1, 1, z)],
})
const wall: Surface = {
  u: linear,
  v: linear,
  points: [p(0, -0.75, -1), p(0, 0.5, -1), p(0, -0.75, 1), p(0, 0.5, 1)],
}
// z = x²+y² and z = 1 - x² - y².
const bowl: Surface = {
  u: quadratic,
  v: quadratic,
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
const dome: Surface = {
  u: quadratic,
  v: quadratic,
  points: [
    p(-1, -1, -1),
    p(0, -1, 1),
    p(1, -1, -1),
    p(-1, 0, 1),
    p(0, 0, 3),
    p(1, 0, 1),
    p(-1, 1, -1),
    p(0, 1, 1),
    p(1, 1, -1),
  ],
}
const trench: Surface = {
  u: quadratic,
  v: linear,
  points: [p(-1, -1, 1), p(0, -1, -1), p(1, -1, 1), p(-1, 1, 1), p(0, 1, -1), p(1, 1, 1)],
}
const crossing: Surface = {
  u: linear,
  v: quadratic,
  points: [p(-1, -1, 1.25), p(1, -1, 1.25), p(-1, 0, -0.75), p(1, 0, -0.75), p(-1, 1, 1.25), p(1, 1, 1.25)],
}
const dot = (a: XYZ, b: XYZ) => a.x * b.x + a.y * b.y + a.z * b.z
const distance = (a: XYZ, b: XYZ) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
function near(x: number, y: number, tol = 1e-8) {
  assert(Math.abs(x - y) < tol, x + ' vs ' + y)
}
type Path = ReturnType<typeof q.surfaceIntersection>[number]
function verify(a: Surface, b: Surface, path: Path) {
  const list = path.samples
  assert(list.length > 1)
  for (const [i, s] of list.entries()) {
    const left = q.surface(a, s.a.u, s.a.v),
      right = q.surface(b, s.b.u, s.b.v)
    near(distance(left.point, s.point), 0)
    near(distance(right.point, s.point), 0)
    near(dot(s.tangent, s.tangent), 1)
    near(dot(s.tangent, left.normal), 0)
    near(dot(s.tangent, right.normal), 0)
    if (i) {
      const last = list[i - 1]
      assert(distance(s.point, last.point) > 1e-11)
      assert(
        dot(s.tangent, p(s.point.x - last.point.x, s.point.y - last.point.y, s.point.z - last.point.z)) > 0,
      )
    }
  }
  if (path.closed) near(distance(list[0].point, list.at(-1)!.point), 0)
}

test('Corrects an off-curve seed and clips both ends to the smaller patch boundaries', () => {
  const a = flat()
  const paths = q.surfaceIntersection(a, wall, [seed(0.55, 0.46, 0.55, 0.48)], 24)
  assert.equal(paths.length, 1)
  const line = paths[0]
  assert(!line.closed)
  verify(a, wall, line)
  const ys = line.samples.map((s) => s.point.y)
  near(Math.min(...ys), -0.75)
  near(Math.max(...ys), 0.5)
  for (const { point } of line.samples) {
    near(point.x, 0)
    near(point.z, 0)
  }
})
test('Two opposed quadratic bowls intersect in a closed circle wholly inside both parameter rectangles', () => {
  const paths = q.surfaceIntersection(bowl, dome, [seed(0.83, 0.51, 0.86, 0.49), seed(0.5, 0.85)], 48)
  assert.equal(paths.length, 1)
  const path = paths[0]
  assert(path.closed)
  assert(path.samples.length >= 80)
  verify(bowl, dome, path)
  let length = 0
  for (const [i, { point }] of path.samples.entries()) {
    near(point.x ** 2 + point.y ** 2, 0.5)
    near(point.z, 0.5)
    if (i) length += distance(point, path.samples[i - 1].point)
  }
  near(length, Math.PI * Math.SQRT2, 0.005)
})
test('Seeds on opposite hyperbola branches return distinct open curves and merge repeated seeds', () => {
  const paths = q.surfaceIntersection(
    trench,
    crossing,
    [seed(0.23, 0.48), seed(0.79, 0.59), seed(0.83, 0.74)],
    40,
  )
  assert.equal(paths.length, 2)
  assert(paths[0].samples[0].point.x * paths[1].samples[0].point.x < 0)
  for (const path of paths) {
    assert(!path.closed)
    verify(trench, crossing, path)
    for (const { point } of path.samples) near(point.x ** 2 - point.y ** 2, 0.25)
    const ends = [path.samples[0], path.samples.at(-1)!]
    for (const end of ends) near(Math.abs(end.point.x), 1)
    near(Math.abs(ends[0].point.y - ends[1].point.y), Math.sqrt(3))
  }
})
test('Rational closed seams, non-unit domains and inserted knots preserve intersection samples', () => {
  const profile = { u: { degree: 1, knots: [-2, -2, 2, 2] }, points: [p(0.7, 0, -1), p(0.7, 0, 1)] }
  const cylinder = q.revolveSurface(profile, { origin: p(0, 0), direction: p(0, 0, 1) })
  const roof = q.insertKnot(trench, 'u', 0.375)
  const paths = q.surfaceIntersection(cylinder, roof, [seed(0, 0.25, 0.5, 0.85)], 32)
  assert.equal(paths.length, 1)
  const path = paths[0]
  assert(path.closed)
  verify(cylinder, roof, path)
  for (const { point, a } of path.samples) {
    near(point.x ** 2 + point.y ** 2, 0.49)
    near(point.z, point.x ** 2)
    near(a.u, 2 * point.z)
  }
})
test('Starting at a boundary and swapping surface order follow the oriented tangent', () => {
  const a = flat()
  const path = q.surfaceIntersection(wall, a, [seed(0, 0.5, 0.5, 0.125)], 12)[0]
  verify(wall, a, path)
  near(Math.abs(path.samples[0].point.y - path.samples.at(-1)!.point.y), 1.25)
})
test('Distinguishes disjoint supports, tangency, degeneracy, invalid seeds and unsupported limits', () => {
  assert.deepEqual(q.surfaceIntersection(flat(), flat(2), [seed(0.5, 0.5)]), [])
  assert.throws(() => q.surfaceIntersection(flat(), flat(), [seed(0.5, 0.5)]), /tangent|coincident/i)
  assert.throws(() => q.surfaceIntersection(bowl, flat(), [seed(0.5, 0.5)]), /tangent|coincident/i)
  assert.throws(() => q.surfaceIntersection(trench, flat(), [seed(0.53, 0.5)]))
  assert.throws(() =>
    q.surfaceIntersection({ ...flat(), points: Array(4).fill(p(0, 0)) }, wall, [seed(0.5, 0.5)]),
  )
  assert.throws(() => q.surfaceIntersection(flat(), wall, [seed(0.5, -0.01)]))
  assert.throws(() => q.surfaceIntersection(flat(), wall, []))
  assert.throws(() => q.surfaceIntersection(flat(), wall, [seed(0.5, 0.5)], 257))
  assert.throws(() => q.surfaceIntersection(flat(), wall, [seed(0.5, 0.5)], 0))
})

test('A transverse circle touching the four parameter edges remains a single loop', () => {
  const a = flat(1)
  const paths = q.surfaceIntersection(bowl, a, [seed(0.8, 0.9), seed(0.2, 0.1)], 32)
  assert.equal(paths.length, 1)
  assert(paths[0].closed)
  verify(bowl, a, paths[0])
  near(Math.max(...paths[0].samples.map((s) => s.point.x)), 1, 0.002)
})

test('Overlapping boxes of separated inclined sheets are still a certified miss', () => {
  const a = { ...flat(), points: [p(-1, -1, -1), p(1, -1, 1), p(-1, 1, -1), p(1, 1, 1)] }
  const b = { ...flat(), points: [p(-1, -1, -0.9), p(1, -1, 1.1), p(-1, 1, -0.9), p(1, 1, 1.1)] }
  assert.deepEqual(q.surfaceIntersection(a, b, [seed(0.5, 0.5)]), [])
})

test('Coarse predictors still follow a curved grazing contact without reporting spurious open arcs', () => {
  const seeds = [0.1, 1.7, 4].map((t) => seed(0.5 + Math.cos(t) / 2, 0.5 + Math.sin(t) / 2))
  const paths = q.surfaceIntersection(bowl, flat(1), seeds, 4)
  assert.equal(paths.length, 1)
  assert(paths[0].closed)
  verify(bowl, flat(1), paths[0])
})

test('A sub-tolerance open segment is unresolved and cannot be reported as a closed seam', () => {
  const tiny = q.extrudeSurface({ u: linear, points: [p(0, -1e-9, -1), p(0, 1e-9, -1)] }, p(0, 0, 2))
  assert.throws(() => q.surfaceIntersection(flat(), tiny, [seed(0.5, 0.5)], 4), /unresolved/)
})

test('Nearly tangent boundary exits clip to four arcs when the circle extends outside the square', () => {
  const r = 1.00001
  const d = (r * Math.SQRT1_2) / 2
  const seeds = [
    seed(0.5 + d, 0.5 + d),
    seed(0.5 + d, 0.5 - d),
    seed(0.5 - d, 0.5 + d),
    seed(0.5 - d, 0.5 - d),
  ]
  const a = flat(r * r)
  const paths = q.surfaceIntersection(bowl, a, seeds, 16)
  assert.equal(paths.length, 4)
  for (const path of paths) {
    assert(!path.closed)
    verify(bowl, a, path)
    for (const node of [path.samples[0], path.samples.at(-1)!]) {
      near(Math.max(Math.abs(node.point.x), Math.abs(node.point.y)), 1)
    }
  }
})
