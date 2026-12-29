import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine, type Part } from '../src/engine.ts'
const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number) => ({ x, y })
const rect = [p(0, 0), p(24, 0), p(24, 14), p(0, 14)]
const notch = [p(0, 0), p(20, 0), p(20, 8), p(8, 8), p(8, 18), p(0, 18)]
function near(a: number, b: number, tol = 1e-8) {
  assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
}
const removed = (r: number) => r * r * (1 - Math.PI / 4)
function verify(part: Part, edges: number, arcs: number) {
  assert.equal(part.topology.euler, 2)
  assert.equal(part.topology.shells, 1)
  assert.ok(e.stl(part).length > 84)
  const text = new TextDecoder().decode(e.step(part))
  const count = (entity: string) => text.split('=' + entity + '(').length - 1
  assert.equal(count('ADVANCED_FACE'), edges + 2)
  assert.equal(count('VERTEX_POINT'), edges * 2)
  assert.equal(count('EDGE_CURVE'), edges * 3)
  assert.equal(count('MANIFOLD_SOLID_BREP'), 1)
  assert.equal(count('CYLINDRICAL_SURFACE'), arcs)
  assert.equal(count('CIRCLE'), arcs * 2)
  assert.equal(count('PLANE'), edges - arcs + 2)
  const uses = new Map<string, string[]>()
  for (const [, id, sense] of text.matchAll(/=ORIENTED_EDGE\('',\*,\*,#(\d+),\.([TF])\.\)/g))
    uses.set(id, [...(uses.get(id) ?? []), sense])
  assert.equal(uses.size, edges * 3)
  for (const senses of uses.values()) assert.deepEqual(senses.sort(), ['F', 'T'])
}
test('rounded prism has exact circular walls, closed edges, cap area and centroid', () => {
  const part = e.filletPrism(rect, [3, 3, 3, 3], 5)
  const a = 24 * 14 - 4 * removed(3)
  const length = 2 * (24 + 14) - 24 + 6 * Math.PI
  const m = part.analytic!
  near(m.volume, a * 5)
  near(m.area, 2 * a + length * 5)
  near(m.centroid[0], 12)
  near(m.centroid[1], 7)
  near(m.centroid[2], 2.5)
  assert.ok(part.volume < m.volume && part.volume > m.volume * 0.999)
  verify(part, 8, 4)
})
test('unequal radii stay on the assigned corners under reversed input and save-time mutation', () => {
  const radii = [1, 0, 4, 2]
  const points = structuredClone(rect)
  const part = e.filletPrism(points, radii, 7)
  const reverse = e.filletPrism(points.toReversed(), radii.toReversed(), 7)
  const a = 24 * 14 - radii.reduce((v, r) => v + removed(r), 0)
  let mx = 24 * 14 * 12,
    my = 24 * 14 * 7
  for (let i = 0; i < 4; i++) {
    const r = radii[i]
    const moment = r ** 3 * (5 / 6 - Math.PI / 4)
    mx -= points[i].x * removed(r) + (points[i].x === 0 ? moment : -moment)
    my -= points[i].y * removed(r) + (points[i].y === 0 ? moment : -moment)
  }
  for (const { analytic: m } of [part, reverse]) {
    near(m!.volume, a * 7)
    near(m!.centroid[0], mx / a)
    near(m!.centroid[1], my / a)
  }
  points[0].x = 999
  radii[0] = 100
  verify(part, 7, 3)
  verify(reverse, 7, 3)
})
test('a concave inside corner adds material with a reversed circular wall', () => {
  const part = e.filletPrism(notch, [0, 0, 0, 3, 0, 0], 6)
  const a = 20 * 8 + 8 * 10 + removed(3)
  const delta = 27 * (5 / 6 - Math.PI / 4) + 8 * removed(3)
  near(part.analytic!.volume, a * 6)
  near(part.analytic!.area, 2 * a + (76 - 6 + 1.5 * Math.PI) * 6)
  near(part.analytic!.centroid[0], (160 * 10 + 80 * 4 + delta) / a)
  near(part.analytic!.centroid[1], (160 * 4 + 80 * 13 + delta) / a)
  assert.ok(part.volume > part.analytic!.volume)
  verify(part, 7, 1)
})
test('a regular hexagon uses the true oblique setbacks and arc length', () => {
  const x = -10000,
    y = 8000,
    r = 2
  const points = Array.from({ length: 6 }, (_, i) =>
    p(x + 12 * Math.cos((i * Math.PI) / 3), y + 12 * Math.sin((i * Math.PI) / 3)),
  )
  const part = e.filletPrism(points, Array(6).fill(r), 3)
  const a = 216 * Math.sqrt(3) - 6 * r * r * (1 / Math.sqrt(3) - Math.PI / 6)
  near(part.analytic!.volume, a * 3)
  near(part.analytic!.area, 2 * a + 3 * (72 - (12 * r) / Math.sqrt(3) + 2 * Math.PI * r))
  near(part.analytic!.centroid[0], x)
  near(part.analytic!.centroid[1], y)
  verify(part, 12, 6)
})
test('invalid polygons, overlapping setbacks and collapsed or touching arcs are refused before export', () => {
  for (const radii of [
    [1, 2],
    [1, 2, 3, -1],
    [0, NaN, 1, 1],
    [8, 8, 8, 8],
    [0, 7, 7, 0],
  ])
    assert.throws(() => e.filletPrism(rect, radii, 1))
  for (const height of [0, -1, Infinity]) assert.throws(() => e.filletPrism(rect, [1, 1, 1, 1], height))
  for (const pts of [
    [rect[0], rect[2], rect[1], rect[3]],
    [...rect, rect[0]],
    [p(0, 0), p(10, 0), p(20, 0), p(10, 8)],
  ])
    assert.throws(() =>
      e.filletPrism(
        pts,
        pts.map(() => 1),
        1,
      ),
    )
  const thin = [p(0, 0), p(15, 0), p(15, 1), p(1, 1), p(1, 15), p(0, 15)]
  assert.throws(() => e.filletPrism(thin, [5, 0, 0, 0, 0, 0], 1))
  verify(e.filletPrism(rect, [0, 0, 0, 0], 2), 4, 0)
})

test('nonadjacent curved edges may neither cross nor touch even with clearance along their original sides', () => {
  const thin = [p(0, 0), p(15, 0), p(15, 1), p(1, 1), p(1, 15), p(0, 15)]
  for (const r of [1.4, 3 - Math.SQRT2])
    assert.throws(() => e.filletPrism(thin, [5, 0, 0, r, 0, 0], 1), /fillet/i)
  verify(e.filletPrism(thin, [5, 0, 0, 2, 0, 0], 1), 8, 2)
})
