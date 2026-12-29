import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startQueries, type Surface } from '../src/queries.ts'
const q = await startQueries(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const line = { degree: 1, knots: [0, 0, 1, 1] }
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const t = (u: number, v: number) => ({ u, v })
const box = (a: number, b: number, c: number, d: number) => [t(a, b), t(c, b), t(c, d), t(a, d)]
const plane: Surface = { u: line, v: line, points: [p(0, 0), p(20, 0), p(0, 10), p(20, 10)] }
const unit = box(0, 0, 1, 1)
const cut = box(0.2, 0.25, 0.4, 0.75)
const kite = [t(0.55, 0.55), t(0.75, 0.15), t(0.95, 0.55), t(0.75, 0.95)]
const near = (x: number, y: number, tol = 1e-9) => assert(Math.abs(x - y) < tol, x + ' vs ' + y)
const plate = [unit.toReversed(), cut, kite]
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const cylinder: Surface = {
  u: quad,
  v: line,
  points: [p(10, 0), p(10, 10), p(0, 10), p(10, 0, 12), p(10, 10, 12), p(0, 10, 12)],
  weights: [1, Math.SQRT1_2, 1, 1, Math.SQRT1_2, 1],
}
test('trimmed planar face has two inner loops, canonical winding, paired interior edges and no unused vertices', () => {
  const m = q.trimSurface(plane, plate, 11)
  const ids = m.triVerts,
    v = m.vertProperties
  assert.equal(new Set(ids).size, v.length / 3)
  let area = 0
  const edges = new Set<string>()
  for (let i = 0; i < ids.length; i += 3) {
    const [a, b, c] = [3 * ids[i], 3 * ids[i + 1], 3 * ids[i + 2]]
    const twice = (v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (v[b + 1] - v[a + 1])
    assert(twice > 1e-12)
    area += twice / 2
    for (const [l, r] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      assert(!edges.has(l + ',' + r))
      edges.add(l + ',' + r)
    }
  }
  near(area, 200 * (1 - 0.1 - 0.16))
  const border = new Map<number, number>()
  for (const use of edges) {
    const [l, r] = use.split(',').map(Number)
    if (edges.has(r + ',' + l)) continue
    assert(!border.has(l))
    border.set(l, r)
  }
  let loops = 0
  while (border.size) {
    const [start] = border.keys()
    let i = start
    do {
      const next = border.get(i)
      assert(next !== undefined)
      border.delete(i)
      i = next
    } while (i !== start)
    loops++
  }
  assert.equal(loops, 3)
  assert.deepEqual(
    q.trimClassify(plane, plate, [
      t(0.3, 0.5),
      t(0.55, 0.55),
      t(0.15, 0.4),
      t(0.75, 0.5),
      t(0, 0),
      t(-0.1, 0.2),
    ]),
    ['outside', 'boundary', 'inside', 'outside', 'boundary', 'outside'],
  )
})
test('concave region in nonunit knot coordinates retains its diagonal and notch', () => {
  const s = { ...plane, u: { degree: 1, knots: [2, 2, 4, 4] }, v: { degree: 1, knots: [-5, -5, 5, 5] } }
  const path = [t(2, -5), t(4, -5), t(4, 5), t(3, 0), t(2, 5)]
  const m = q.trimSurface(s, [path], 9)
  near(m.uvArea, 15)
  near(m.area, 150)
  assert.deepEqual(q.trimClassify(s, [path], [t(3, 1), t(3, 0), t(3, -1)]), ['outside', 'boundary', 'inside'])
})
test('oblique trim crosses a rational knot span and STEP retains the exact supporting surface and both wires', () => {
  const s = q.insertKnot(cylinder, 'u', 0.33)
  const triangle = [t(0.1, 0.1), t(0.9, 0.1), t(0.5, 0.85)]
  const loops = [unit, triangle]
  const m = q.trimSurface(s, loops, 21)
  near(m.uvArea, 0.7)
  for (let i = 0; i < m.vertProperties.length; i += 3)
    near(Math.hypot(m.vertProperties[i], m.vertProperties[i + 1]), 10)
  const data = q.trimmedStep(s, loops)
  const step = new TextDecoder().decode(data)
  for (const [entity, count] of [
    ['OPEN_SHELL', 1],
    ['ADVANCED_FACE', 1],
    ['FACE_OUTER_BOUND', 1],
    ['FACE_BOUND', 1],
    ['EDGE_CURVE', 7],
    ['VERTEX_POINT', 7],
    ['B_SPLINE_SURFACE_WITH_KNOTS', 1],
    ['RATIONAL_B_SPLINE_CURVE', 7],
  ] as const)
    assert.equal(step.split(entity + '(').length - 1, count, entity)
  assert(!step.includes('CLOSED_SHELL'))
})
test('unsupported trims reject touching loops, nesting, crossings, off-domain points, collapsed edges and folded supports', () => {
  for (const loops of [
    [unit, cut, cut],
    [unit, box(0, 0.1, 0.2, 0.5)],
    [unit, cut, box(0.21, 0.3, 0.23, 0.44)],
    [cut, unit],
    [[unit[0], unit[2], unit[1], unit[3]]],
    [[...cut, cut[0]]],
    [box(0, 0, 1.1, 1)],
    [],
  ]) {
    assert.throws(() => q.trimSurface(plane, loops, 16), /trim/i)
    assert.throws(() => q.trimmedStep(plane, loops), /trim/i)
  }
  assert.throws(
    () => q.trimSurface({ ...plane, points: [p(0, 0), p(1, 0), p(1, 1), p(0, 1)] }, [unit]),
    /trim/i,
  )
  assert.throws(() => q.trimSurface(plane, [unit], 0))
})
test('short diagonal uses perpendicular distance for boundary classification', () => {
  const opening = [t(0.4, 0.4), t(0.40002, 0.40002), t(0.4, 0.6), t(0.2, 0.6), t(0.2, 0.4)]
  const probes = [t(0.40001, 0.400009), t(0.40001, 0.400011), t(0.40001, 0.40001)]
  assert.deepEqual(q.trimClassify(plane, [unit, opening], probes), ['inside', 'outside', 'boundary'])
})
test('wire vertices near the same sampling row remain connected', () => {
  const ring = [t(0, 1 - (1 - 1 / 3)), t(1 / 3, 1 / 3), t(1 / 3, 2 / 3), t(0, 2 / 3)]
  for (const n of [4, 6, 12, 24]) {
    const m = q.trimSurface(plane, [ring], n)
    near(m.area, 200 / 9)
    assert.equal(new Set(m.triVerts).size, m.vertProperties.length / 3)
  }
  const step = new TextDecoder().decode(q.trimmedStep(plane, [ring]))
  assert.equal(step.split('=EDGE_CURVE(').length - 1, 4)
})
