import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type XYZ, type Surface } from '../src/queries.ts'
const q = await startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0): XYZ => ({ x, y, z })
const linear = { degree: 1, knots: [0, 0, 1, 1] }
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const sheet: Surface = { u: linear, v: linear, points: [p(0, 0), p(4, 0), p(0, 2), p(4, 2, 3)] }
const arc = { u: quad, points: [p(10, 0), p(10, 10), p(0, 10)], weights: [1, Math.SQRT1_2, 1] }
const barrel = q.extrudeSurface(arc, p(0, 0, 12))
function step(s: Surface) {
  const bytes = q.surfaceStep(s)
  assert(bytes instanceof Uint8Array)
  const text = new TextDecoder().decode(bytes)
  assert.match(text, /^ISO-10303-21;/)
  assert.match(text, /END-ISO-10303-21;\n$/)
  for (const [entity, count] of [
    ['OPEN_SHELL', 1],
    ['SHELL_BASED_SURFACE_MODEL', 1],
    ['ADVANCED_FACE', 1],
    ['FACE_OUTER_BOUND', 1],
    ['EDGE_LOOP', 1],
    ['EDGE_CURVE', 4],
    ['ORIENTED_EDGE', 4],
    ['VERTEX_POINT', 4],
  ] as const) {
    assert.equal(text.split('=' + entity + '(').length - 1, count, entity)
  }
  assert.doesNotMatch(text, /CLOSED_SHELL|MANIFOLD_SOLID_BREP|FACETED_BREP|TRIANGULATED_FACE_SET/)
  return text
}
test('An open patch emits one bounded STEP face, four shared corners and four spline edges', () => {
  const text = step(sheet)
  assert.equal(text.split('B_SPLINE_SURFACE_WITH_KNOTS(').length - 1, 1)
  assert.equal(text.split('B_SPLINE_CURVE_WITH_KNOTS(').length - 1, 4)
  assert.doesNotMatch(text, /RATIONAL_B_SPLINE_SURFACE/)
})
test('A rational patch retains its weights and the exact knot multiplicities after refinement', () => {
  const text = step(q.insertKnot(barrel, 'u', 0.375))
  assert.match(text, /RATIONAL_B_SPLINE_SURFACE\(/)
  assert.match(text, /RATIONAL_B_SPLINE_CURVE\(/)
  const first = 1 + 0.375 * (Math.SQRT1_2 - 1)
  const second = Math.SQRT1_2 + 0.375 * (1 - Math.SQRT1_2)
  const net = `((1.0,1.0),(${first},${first}),(${second},${second}),(1.0,1.0))`
  assert(text.includes(`RATIONAL_B_SPLINE_SURFACE(${net})`))
  assert.match(text, /\(3,1,3\),\(2,2\),\(0\.0,0\.375,1\.0\)/)
})
test('Closed seams, nonclamped domains, folds and collapsed corners are unsupported', () => {
  const tube = q.revolveSurface(
    { u: linear, points: [p(10, 0), p(10, 0, 15)] },
    { origin: p(0, 0), direction: p(0, 0, 1) },
  )
  assert.equal(q.surfaceStep(tube), null)
  assert.equal(q.surfaceStep({ ...sheet, u: { degree: 1, knots: [-1, 0, 1, 2] } }), null)
  assert.equal(q.surfaceStep({ ...sheet, points: [p(0, 0), p(0, 0), p(0, 1), p(1, 1)] }), null)
  assert.equal(q.surfaceStep({ ...sheet, points: [p(0, 0), p(2, 0), p(2, 2), p(0, 2)] }), null)
  assert.equal(q.surfaceStep({ ...sheet, points: [p(0, 0), p(2, 0), p(0, 2), p(0, 0)] }), null)
  assert.equal(q.surfaceStep({ ...barrel, weights: [1, 0, 1, 1, 0, 1] }), null)
  step(barrel)
})

test('The adapter retries with a larger buffer without truncating the control net', () => {
  const axis = {
    degree: 12,
    knots: [...Array(13).fill(0), 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, ...Array(13).fill(1)],
  }
  const points = Array.from({ length: 400 }, (_, k) => {
    const x = (k % 20) / 19,
      y = Math.floor(k / 20) / 19
    return p(x, y, x * y)
  })
  const text = step({ u: axis, v: axis, points })
  assert(text.length > 32768)
  assert.equal(text.split('=CARTESIAN_POINT(').length - 1, 400)
})

test('Regular local frames cannot authorize a sheet whose separated knot spans intersect', () => {
  const crossed = q.extrudeSurface(
    { u: { degree: 1, knots: [0, 0, 0.25, 0.75, 1, 1] }, points: [p(0, 0), p(2, 2), p(0, 2), p(2, 0)] },
    p(0, 0, 4),
  )
  assert.equal(q.surfaceStep(crossed), null)
})

function cubicStrip(delta: number): Surface {
  // x(u) = 1000 [(u−a)^3 + delta (u−a)]. Its derivative reverses
  // in a narrow interval when delta is negative. At zero it has a
  // stationary double root without a change in normal orientation.
  const a = 0.31
  const f = (u: number) => 1000 * ((u - a) ** 3 + delta * (u - a))
  const d = (u: number) => 1000 * (3 * (u - a) ** 2 + delta)
  const xs = [f(0), f(0) + d(0) / 3, f(1) - d(1) / 3, f(1)]
  return {
    u: { degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1] },
    v: linear,
    points: [0, 10].flatMap((y) => xs.map((x) => p(x, y))),
  }
}

test('a narrow fold between grid stations blocks both open and trimmed STEP export', () => {
  const s = cubicStrip(-2e-5)
  const square = [
    [
      { u: 0, v: 0 },
      { u: 1, v: 0 },
      { u: 1, v: 1 },
      { u: 0, v: 1 },
    ],
  ]
  for (const u of [0.31 - Math.sqrt(2e-5), 0.31, 0.31 + Math.sqrt(2e-5)]) {
    const a = q.surface(s, u, 0.5)
    assert.ok(Math.abs(a.point.x) < 1e-10)
    assert.equal(Math.sign(a.normal.z), u === 0.31 ? -1 : 1)
  }
  assert.equal(q.surfaceStep(s)?.length, undefined)
  assert.throws(() => q.trimmedStep(s, square), /trim/i)
  assert.throws(() => q.trimSurface(s, square), /trim/i)
})

test('a double derivative root is singular even when the normal does not reverse', () => {
  const s = cubicStrip(0)
  assert.equal(q.surfaceStep(s)?.length, undefined)
  const refined = q.insertKnot(q.insertKnot(s, 'u', 0.29), 'v', 0.44)
  assert.equal(q.surfaceStep(refined)?.length, undefined)
  step(q.insertKnot(cubicStrip(2e-5), 'u', 0.29))
})

test('a rationally weighted folded strip is rejected after transposition and nonuniform refinement', () => {
  const source = cubicStrip(-2e-5)
  const points = [0, 1, 2, 3].flatMap((i) => [source.points[i], source.points[4 + i]])
  const s: Surface = { u: linear, v: source.u, points, weights: [1, 2, 1, 2, 1, 2, 1, 2] }
  assert.equal(q.surfaceStep(s)?.length, undefined)
  assert.equal(q.surfaceStep(q.insertKnot(s, 'v', 0.57))?.length, undefined)
})

test('parallel nonzero partial derivatives also lose rank, including on a rotated surface', () => {
  // X = u+v, Y = x(u) for the stationary cubic above. Both tangent
  // vectors are nonzero, with the same direction at the stationary point.
  const source = cubicStrip(0)
  const points = source.points.map(({ x }, i) => {
    const a = (i % 4) / 3 + Math.floor(i / 4)
    return p(a + x, 2 * a - x, 3 * a + x)
  })
  const s = { ...source, points }
  assert.equal(q.surfaceStep(s)?.length, undefined)
})
