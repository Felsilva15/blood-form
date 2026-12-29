import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine, type Part } from '../src/engine.ts'
import { feature } from '../src/project.ts'
const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const first = feature({ shape: 1, width: 20, depth: 12, x: 3, y: -4, z: 7 })
const second = { ...first, x: 9, y: 4 }
const near = (a: number, b: number, tol = 1e-7) => assert(Math.abs(a - b) < tol, a + ' vs ' + b)
function inspect(p: Part, curves: number, lines: number) {
  const text = new TextDecoder().decode(e.step(p))
  assert.equal(p.topology.euler, 2)
  assert.equal(p.topology.shells, 1)
  assert.equal(text.split('=ADVANCED_FACE(').length - 1, curves + lines + 2)
  assert.equal(text.split('=CYLINDRICAL_SURFACE(').length - 1, curves)
  assert.equal(text.split('=PLANE(').length - 1, lines + 2)
  assert.equal(text.split('=CIRCLE(').length - 1, 2 * curves)
  const edges = new Map<string, string[]>()
  for (const [, id] of text.matchAll(/(#\d+)=EDGE_CURVE\(/g)) edges.set(id, [])
  for (const [, id, sense] of text.matchAll(/=ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/g))
    edges.get(id)!.push(sense)
  assert.equal(edges.size, 3 * (curves + lines))
  for (const uses of edges.values()) assert.deepEqual(uses.sort(), ['F', 'T'])
  assert.equal(e.stl(p).length, 84 + p.mesh.source.length * 50)
  return text
}
test('constant radius joins of two cylinders preserve tangent walls and independent segment integrals', () => {
  for (const operation of ['union', 'intersection'] as const) {
    const p = e.combine([first], [second], operation, { kind: 'fillet', distance: 2.5 })
    // Two equal circular segments and a central rectangle. Add the two
    // small outer segments on a lens and subtract the concavities on a union.
    const sign = operation === 'union' ? -1 : 1
    const a = Math.acos(5 / (10 - sign * 2.5))
    const theta = operation === 'union' ? Math.PI - a : a
    const phi = Math.PI - 2 * a
    const area =
      200 * (theta - Math.sin(theta) * Math.cos(theta)) +
      5 * Math.cos(a) * 20 * Math.sin(a) +
      sign * 6.25 * (phi - Math.sin(phi))
    const perimeter = 40 * theta + 5 * phi
    near(p.analytic!.volume, 12 * area)
    near(p.analytic!.area, 2 * area + 12 * perimeter)
    near(p.analytic!.centroid[0], 6)
    near(p.analytic!.centroid[1], 0)
    near(p.analytic!.centroid[2], 13)
    assert(Math.abs(p.volume / p.analytic!.volume - 1) < 0.003)
    inspect(p, 4, 0)
  }
})
test('chamfers use chord setbacks on each curved wall', () => {
  for (const operation of ['union', 'intersection'] as const) {
    const p = e.combine([first], [second], operation, { kind: 'chamfer', distance: 2 })
    const angle = Math.PI / 3 + (operation === 'union' ? 1 : -1) * 2 * Math.asin(0.1)
    const beta = operation === 'union' ? Math.PI - angle : angle
    const span = Math.abs(20 * Math.cos(angle) - 10)
    const area = 200 * (beta - Math.sin(beta) * Math.cos(beta)) + span * 20 * Math.sin(angle)
    near(p.analytic!.volume, 12 * area)
    near(p.analytic!.area, 2 * area + 12 * (40 * beta + 2 * span))
    inspect(p, 2, 2)
  }
})
test('rounding a cut reduces its volume, supports one end only and keeps its source after edits', () => {
  const tool = { ...second, width: 16 }
  const raw = e.combine([first], [tool], 'cut')
  const one = e.combine([first], [tool], 'cut', { kind: 'fillet', distance: 1.5, opposite: 0 })
  const two = e.combine([first], [tool], 'cut', { kind: 'fillet', distance: 1.5 })
  assert(raw.analytic!.volume > one.analytic!.volume)
  near(raw.analytic!.volume + two.analytic!.volume, 2 * one.analytic!.volume)
  const unequal = e.combine([first], [tool], 'cut', { kind: 'fillet', distance: 0.5, opposite: 1.5 })
  assert(two.analytic!.volume < unequal.analytic!.volume && unequal.analytic!.volume < one.analytic!.volume)
  const flat = e.combine([first], [tool], 'cut', { kind: 'chamfer', distance: 1, opposite: 0 })
  assert(flat.analytic!.volume < raw.analytic!.volume)
  tool.width = 30
  inspect(one, 3, 0)
  inspect(two, 4, 0)
  inspect(unequal, 4, 0)
  inspect(flat, 2, 1)
})
test('finishes follow the frame after a rotation and reverse the correct side', () => {
  const turn = feature({ transform: 1, angle: 90, dir_x: 1, dir_z: 0 })
  const opts = { kind: 'fillet' as const, distance: 2, opposite: 1 }
  const h = e.combine([first], [second], 'union', opts)
  const v = e.combine([first, turn], [second, turn], 'union', opts)
  near(v.analytic!.volume, h.analytic!.volume)
  near(v.analytic!.centroid[1], -13)
  near(v.analytic!.centroid[2], h.analytic!.centroid[1])
  inspect(v, 4, 0)
})
test('refuse singular offsets, invalid radii, lost arcs and unsupported junctions', () => {
  for (const d of [-1, 0, 5, 6, NaN, Infinity])
    assert.throws(() => e.combine([first], [second], 'intersection', { kind: 'fillet', distance: d }))
  for (const bad of [
    { ...first, shape: 7 },
    { ...second, depth: 6 },
    { ...second, x: 3, y: -4 },
    { ...second, x: 23, y: -4 },
    { ...second, x: 26, y: -4 },
  ]) {
    assert.throws(() => e.combine([first], [bad], 'union', { kind: 'fillet', distance: 1 }))
  }
  assert.throws(() => e.combine([first], [second], 'cut', { kind: 'fillet', distance: 1, opposite: -1 }))
  assert.throws(() => e.combine([first], [second], 'intersection', { kind: 'chamfer', distance: 10 }))
  assert.throws(() => e.combine([first], [second], 'union', { kind: 'chamfer', distance: 19 }))
  assert.throws(() => e.combine([first], [second], 'cut', { kind: 'invalid' as 'fillet', distance: 1 }))
})
test('an explicit non-finite second distance must not fall back to the first seam size', () => {
  for (const opposite of [NaN, Infinity, -Infinity]) {
    assert.throws(() => e.combine([first], [second], 'union', { kind: 'fillet', distance: 1, opposite }))
  }
})
