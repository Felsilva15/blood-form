import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type Plane, type Surface, type TrimUV } from '../src/queries.ts'

const q = await startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const line = { degree: 1, knots: [0, 0, 1, 1] }
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const square: Surface = { u: line, v: line, points: [p(-1, -1), p(1, -1), p(-1, 1), p(1, 1)] }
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
const saddle: Surface = { ...square, points: [p(-1, -1, 1), p(1, -1, -1), p(-1, 1, -1), p(1, 1, 1)] }
const level = (z: number): Plane => ({ kind: 'plane', origin: p(0, 0, z), axis: p(0, 0, 1) })
const uv = (u: number, v: number) => ({ u, v })
const near = (a: number, b: number, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' vs ' + b)
function area(loop: readonly TrimUV[]) {
  let sum = 0
  for (const [i, a] of loop.entries()) {
    const b = loop[(i + 1) % loop.length]
    sum += a.u * b.v - b.u * a.v
  }
  return sum / 2
}

test('A corner-to-corner section closes on the chart boundary as one oriented triangle', () => {
  const regions = q.surfacePlaneTrim(square, { kind: 'plane', origin: p(0, 0), axis: p(1, -1) }, 'positive')
  assert.equal(regions.length, 1)
  const loops = regions[0]
  assert.equal(loops.length, 1)
  assert.equal(loops[0].length, 3)
  near(area(loops[0]), 0.5)
  near(q.trimSurface(square, loops).area, 2)
  assert.deepEqual(q.trimClassify(square, loops, [uv(0.5, 0.5), uv(0.8, 0.2), uv(0.2, 0.8)]), [
    'boundary',
    'inside',
    'outside',
  ])
})
test('Section endpoints use true knot coordinates and produce a trimmed STEP wire', () => {
  const s = { ...square, u: { degree: 1, knots: [2, 2, 6, 6] }, v: { degree: 1, knots: [-1, -1, 3, 3] } }
  const regions = q.surfacePlaneTrim(s, { kind: 'plane', origin: p(0.25, 0), axis: p(1, 0) }, 'positive', 16)
  const loops = regions[0]
  assert.equal(loops[0].length, 4)
  near(Math.min(...loops[0].map((a) => a.u)), 4.5)
  near(q.trimSurface(s, loops, 9).uvArea, 6)
  const text = new TextDecoder().decode(q.trimmedStep(s, loops))
  assert(text.includes('OPEN_SHELL'))
  assert.equal(text.split('=EDGE_CURVE(').length - 1, 4)
})
test('Reversing an interior cut converts a disk into a hole with complementary area', () => {
  const disk = q.surfacePlaneTrim(bowl, level(0.25), 'negative', 24)
  const hole = q.surfacePlaneTrim(bowl, level(0.25), 'positive', 24)
  assert.equal(disk.length, 1)
  assert.equal(hole.length, 1)
  assert.equal(disk[0].length, 1)
  assert.equal(hole[0].length, 2)
  near(area(disk[0][0]), Math.PI / 16, 0.002)
  near(area(disk[0][0]), -area(hole[0][1]))
  for (const point of disk[0][0]) near(q.surface(bowl, point.u, point.v).point.z, 0.25)
  const m = q.trimSurface(bowl, disk[0])
  const n = q.trimSurface(bowl, hole[0])
  near(m.uvArea + n.uvArea, 1)
  assert.deepEqual(q.trimClassify(bowl, hole[0], [uv(0.5, 0.5), uv(0.1, 0.1)]), ['outside', 'inside'])
})
test('Two open hyperbola branches bound disjoint islands or one central region', () => {
  const islands = q.surfacePlaneTrim(saddle, level(0.25), 'positive', 16)
  const central = q.surfacePlaneTrim(saddle, level(0.25), 'negative', 16)
  assert.equal(islands.length, 2)
  assert.equal(central.length, 1)
  const pieces = islands.map((loops) => q.trimSurface(saddle, loops, 12).uvArea)
  near(pieces[0], pieces[1])
  near(pieces[0] + pieces[1] + q.trimSurface(saddle, central[0], 12).uvArea, 1)
})
test('A miss selects all or nothing. Ambiguous, tangent or coincident cuts fail explicitly', () => {
  assert.deepEqual(q.surfacePlaneTrim(square, level(2), 'positive'), [])
  const full = q.surfacePlaneTrim(square, level(2), 'negative')
  assert.equal(full.length, 1)
  near(q.trimSurface(square, full[0]).uvArea, 1)
  assert.throws(() => q.surfacePlaneTrim(square, level(0), 'positive'))
  assert.throws(() => q.surfacePlaneTrim(bowl, level(0), 'negative'))
  assert.throws(() => q.surfacePlaneTrim(saddle, level(0), 'negative'))
  assert.throws(() => q.surfacePlaneTrim(square, level(1), 'positive', 0))
})

test('Nested section cycles produce an annulus or a separate island inside the outer hole', () => {
  // z=(r²−1/16)(r²−9/16). These are the degree-four Bernstein
  // coefficients for x² and x⁴ on the interval from −1 to 1.
  const square = [1, 0, -1 / 3, 0, 1]
  const fourth = [1, -1, 1, -1, 1]
  const quartic = { degree: 4, knots: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1] }
  const points = []
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 5; i++) {
      const a = square[i],
        b = square[j]
      points.push(p(i / 2 - 1, j / 2 - 1, fourth[i] + fourth[j] + 2 * a * b - (10 / 16) * (a + b) + 9 / 256))
    }
  const patch = { u: quartic, v: quartic, points }
  const rim = q.surfacePlaneTrim(patch, level(0), 'negative', 16)
  const islands = q.surfacePlaneTrim(patch, level(0), 'positive', 16)
  assert.equal(rim.length, 1)
  assert.equal(rim[0].length, 2)
  assert.equal(islands.length, 2)
  assert.deepEqual(islands.map((r) => r.length).sort(), [1, 2])
  const annulus = q.trimSurface(patch, rim[0], 12)
  const other = islands.reduce((sum, r) => sum + q.trimSurface(patch, r, 12).uvArea, 0)
  near(annulus.uvArea + other, 1)
  near(annulus.uvArea, Math.PI / 8, 0.01)
  assert.deepEqual(q.trimClassify(patch, rim[0], [uv(0.5, 0.5), uv(0.75, 0.5), uv(0.95, 0.5)]), [
    'outside',
    'inside',
    'outside',
  ])
})
