import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startQueries, type Surface, type SurfaceIntersectionPath, type XYZ } from '../src/queries.ts'

const q = await startQueries(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0): XYZ => ({ x, y, z })
const linear = { degree: 1, knots: [0, 0, 1, 1] }
const quadratic = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const quartic = { degree: 4, knots: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1] }
const flat = (z = 0): Surface => ({
  u: linear,
  v: linear,
  points: [p(-1, -1, z), p(1, -1, z), p(-1, 1, z), p(1, 1, z)],
})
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
const saddle: Surface = {
  u: linear,
  v: linear,
  points: [p(-1, -1, 1), p(1, -1, -1), p(-1, 1, -1), p(1, 1, 1)],
}
function radial(r1: number, r2: number): Surface {
  const a = r1 * r1,
    b = r2 * r2
  // Polynomial (x² + y² − a)(x² + y² − b) in degree-four Bernstein form.
  const square = [1, 0, -1 / 3, 0, 1],
    fourth = [1, -1, 1, -1, 1]
  const points = []
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 5; i++) {
      const x = square[i],
        y = square[j]
      points.push(p(i / 2 - 1, j / 2 - 1, fourth[i] + fourth[j] + 2 * x * y - (a + b) * (x + y) + a * b))
    }
  return { u: quartic, v: quartic, points }
}
const distance = (a: XYZ, b: XYZ) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const dot = (a: XYZ, b: XYZ) => a.x * b.x + a.y * b.y + a.z * b.z
function near(a: number, b: number, eps = 1e-8) {
  assert(Math.abs(a - b) < eps, a + ' vs ' + b)
}
function verify(a: Surface, b: Surface, path: SurfaceIntersectionPath, closed: boolean) {
  assert.equal(path.closed, closed)
  assert(path.samples.length > 2)
  for (const { point, tangent, a: left, b: right } of path.samples) {
    const x = q.surface(a, left.u, left.v),
      y = q.surface(b, right.u, right.v)
    near(distance(point, x.point), 0)
    near(distance(point, y.point), 0)
    near(dot(tangent, tangent), 1)
    near(dot(tangent, x.normal), 0)
    near(dot(tangent, y.normal), 0)
  }
  const first = path.samples[0],
    last = path.samples.at(-1)!
  if (closed) near(distance(first.point, last.point), 0)
  else
    for (const node of [first, last]) {
      const sides = ([a, b] as const).flatMap((s, i) => {
        const t = i === 0 ? node.a : node.b
        return (['u', 'v'] as const).map((axis) => {
          const k = s[axis]
          return Math.min(
            Math.abs(t[axis] - k.knots[k.degree]),
            Math.abs(t[axis] - k.knots.at(-k.degree - 1)!),
          )
        })
      })
      near(Math.min(...sides), 0)
    }
}
test('Discovers disconnected branches and suppresses duplicate paths across many overlapping cells', () => {
  const level = flat(0.25)
  const paths = q.discoverIntersections(saddle, level)
  assert.equal(paths.length, 2)
  assert(paths[0].samples[0].point.x * paths[1].samples[0].point.x < 0)
  for (const path of paths) {
    verify(saddle, level, path, false)
    for (const { point } of path.samples) near(point.x * point.y, 0.25)
  }
})
test('Finds two nested closed curves between regular surfaces without any boundary crossings', () => {
  const s = radial(0.28, 0.73),
    plane = flat()
  const paths = q.discoverIntersections(s, plane, 48)
  assert.equal(paths.length, 2)
  const radii = paths
    .map((path) => {
      verify(s, plane, path, true)
      const { x, y } = path.samples[0].point
      return Math.hypot(x, y)
    })
    .sort()
  near(radii[0], 0.28)
  near(radii[1], 0.73)
})
test('Finds a small off-grid interior loop between curved sheets even at moderate output resolution', () => {
  const small = {
    ...bowl,
    points: bowl.points.map(({ x, y, z }) =>
      p(x, y, z - 2 * 0.117 * x + 2 * 0.193 * y + 0.117 ** 2 + 0.193 ** 2),
    ),
  }
  const other = { ...small, points: small.points.map(({ x, y, z }) => p(x, y, 2e-6 - z)) }
  const paths = q.discoverIntersections(small, other, 24)
  assert.equal(paths.length, 1)
  verify(small, other, paths[0], true)
  for (const { point } of paths[0].samples) near(Math.hypot(point.x - 0.117, point.y + 0.193), 0.001)
})
test('Traces each of four short arcs where a circle leaves the finite patch', () => {
  const plane = flat(1.21)
  const paths = q.discoverIntersections(plane, bowl, 40)
  assert.equal(paths.length, 4)
  const signs = new Set()
  for (const path of paths) {
    verify(plane, bowl, path, false)
    const { x, y } = path.samples[0].point
    signs.add([Math.sign(x), Math.sign(y)].join())
  }
  assert.equal(signs.size, 4)
})
test('A multispan rational cylinder and a curved roof yield one closed seam, including nonunit knots', () => {
  const s = q.revolveSurface(
    { u: { degree: 1, knots: [-2, -2, 2, 2] }, points: [p(0.7, 0, -1), p(0.7, 0, 1)] },
    { origin: p(0, 0), direction: p(0, 0, 1) },
  )
  const roof = q.insertKnot(
    { ...bowl, points: bowl.points.map(({ x, y, z }) => p(x, y, z * 0.5 + x * 0.3)) },
    'u',
    0.37,
  )
  const paths = q.discoverIntersections(s, roof, 32)
  assert.equal(paths.length, 1)
  verify(s, roof, paths[0], true)
  for (const { point } of paths[0].samples) {
    near(point.z, 0.245 + 0.3 * point.x)
    near(Math.hypot(point.x, point.y), 0.7)
  }
})
test('Disjoint control hulls and disjoint patches with intersecting original hulls are certified misses', () => {
  assert.deepEqual(q.discoverIntersections(flat(), flat(1)), [])
  assert.deepEqual(q.discoverIntersections(bowl, flat(-0.005)), [])
})
test('Tangency, coincidence, singular frames and invalid arguments never become an empty success', () => {
  assert.throws(() => q.discoverIntersections(bowl, flat()), /tangent|unresolved/i)
  assert.throws(() => q.discoverIntersections(flat(), flat()), /tangent|coincident/i)
  assert.throws(() => q.discoverIntersections({ ...flat(), points: Array(4).fill(p(0, 0)) }, flat()))
  assert.throws(() => q.discoverIntersections(saddle, flat(), 0))
  assert.throws(() => q.discoverIntersections(saddle, flat(), 257))
})

test('Closely spaced loops are each traversed once even when coarse discovery was requested', () => {
  const sheet = radial(0.42, 0.425)
  for (const steps of [8, 24]) {
    const paths = q.discoverIntersections(sheet, flat(), steps)
    assert.equal(paths.length, 2)
    const radii = []
    for (const path of paths) {
      const samples = path.samples
      const radius = Math.hypot(samples[0].point.x, samples[0].point.y)
      radii.push(radius)
      let length = 0
      for (let i = 1; i < samples.length; i++) length += distance(samples[i - 1].point, samples[i].point)
      near(length, 2 * Math.PI * radius, 0.004)
    }
    radii.sort()
    near(radii[0], 0.42)
    near(radii[1], 0.425)
  }
})
