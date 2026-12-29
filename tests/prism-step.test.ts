import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type Surface, type TrimLoops, type XYZ } from '../src/queries.ts'
import { startEngine } from '../src/engine.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const e = await startEngine(wasm)
const q = await startQueries(wasm)
const p = (x: number, y: number, z = 0): XYZ => ({ x, y, z })
const uv = (u: number, v: number) => ({ u, v })
const line = { degree: 1, knots: [0, 0, 1, 1] }
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const square = [uv(0, 0), uv(1, 0), uv(1, 1), uv(0, 1)]
const hole = [uv(0.25, 0.25), uv(0.75, 0.25), uv(0.75, 0.75), uv(0.25, 0.75)]
const plate: Surface = { u: line, v: line, points: [p(0, 0), p(12, 0), p(0, 8), p(12, 8)] }
const curved: Surface = {
  u: quad,
  v: line,
  points: [p(10, 0), p(10, 10), p(0, 10), p(10, 0, 12), p(10, 10, 12), p(0, 10, 12)],
  weights: [1, Math.SQRT1_2, 1, 1, Math.SQRT1_2, 1],
}

function check(source: Surface, loops: TrimLoops, direction: XYZ, steps: number) {
  const part = e.extrudeSurface(source, loops, direction, steps)
  const text = new TextDecoder().decode(e.step(part))
  const n = loops.reduce((sum, w) => sum + w.length, 0)
  const entities = new Map<string, string>()
  for (const [, id, body] of text.matchAll(/(#\d+)=([^;]+);/g)) {
    assert(!entities.has(id))
    entities.set(id, body)
  }
  const list = [...entities.values()]
  for (const record of list) for (const ref of record.match(/#\d+/g) ?? []) assert(entities.has(ref), ref)
  const count = (type: string) => list.filter((s) => s.startsWith(type + '(')).length
  assert.equal(count('MANIFOLD_SOLID_BREP'), 1)
  assert.equal(count('CLOSED_SHELL'), 1)
  assert.equal(count('ADVANCED_FACE'), n + 2)
  assert.equal(count('FACE_OUTER_BOUND'), n + 2)
  assert.equal(count('FACE_BOUND'), 2 * (loops.length - 1))
  assert.equal(count('VERTEX_POINT'), 2 * n)
  assert.equal(count('EDGE_CURVE'), 3 * n)
  assert.equal(count('ORIENTED_EDGE'), 6 * n)
  assert.equal(text.split('B_SPLINE_SURFACE_WITH_KNOTS(').length - 1, n + 2)
  assert.equal(text.split('B_SPLINE_CURVE_WITH_KNOTS(').length - 1, 2 * n)
  assert.equal(count('LINE'), n)
  assert.doesNotMatch(text, /OPEN_SHELL|FACETED_BREP|TRIANGULATED_FACE_SET/)
  const uses = new Map<string, string[]>()
  for (const body of list.filter((s) => s.startsWith('EDGE_LOOP('))) {
    let first = '',
      last = ''
    for (const id of body.match(/#\d+/g) ?? []) {
      const use = entities.get(id)!
      const [edge] = use.match(/#\d+/g)!
      const [a, b] = entities.get(edge)!.match(/#\d+/g)!
      const forward = use.endsWith('.T.)')
      const from = forward ? a : b,
        to = forward ? b : a
      if (first === '') first = from
      else assert.equal(last, from)
      last = to
      uses.set(edge, [...(uses.get(edge) ?? []), forward ? 'F' : 'R'])
    }
    assert.equal(last, first)
  }
  assert.equal(uses.size, 3 * n)
  for (const pair of uses.values()) assert.deepEqual(pair.sort(), ['F', 'R'])
  return text
}

test('Oblique trimmed prisms share every rim and generator across two opposite oriented uses', () => {
  for (const direction of [p(3, 1, 5), p(-3, -1, -5)]) {
    const text = check(plate, [square.toReversed(), hole], direction, 8)
    assert.equal(text.split('=FACE_BOUND(').length - 1, 2)
  }
})
test('Rational caps, knot-crossing trim edges and ruled walls survive the STEP export', () => {
  const s = q.insertKnot(curved, 'u', 0.375)
  const ring = [uv(0.1, 0.1), uv(0.9, 0.25), uv(0.85, 0.85), uv(0.15, 0.9)]
  const text = check(s, [ring], p(2, 2), 12)
  assert.equal(text.split('RATIONAL_B_SPLINE_SURFACE(').length - 1, 6)
  assert.equal(text.split('RATIONAL_B_SPLINE_CURVE(').length - 1, 8)
  assert(text.includes('0.375'))
})
test('STEP is independent of the display resolution and retains a snapshot of the source patch', () => {
  const source = structuredClone(curved)
  const part = e.extrudeSurface(source, [square], p(2, 2), 6)
  source.points[0].x = 999
  const first = new TextDecoder().decode(e.step(part))
  const next = check(curved, [square], p(2, 2), 14)
  assert.equal(first.split('DATA;')[1], next.split('DATA;')[1])
  assert(!first.includes('999.0'))
})
test('In-plane, zero and crossing trim requests do not export a degenerate shell', () => {
  assert.throws(() => e.extrudeSurface(plate, [square], p(1, 0)))
  assert.throws(() => e.extrudeSurface(plate, [square], p(0, 0)))
  assert.throws(() => e.extrudeSurface(plate, [square, hole, hole], p(0, 0, 2)))
})

test('Two apertures retain distinct inner wires on each prism cap', () => {
  const a = [uv(0.1, 0.1), uv(0.3, 0.1), uv(0.3, 0.5), uv(0.1, 0.5)]
  const b = [uv(0.6, 0.2), uv(0.8, 0.2), uv(0.8, 0.8), uv(0.6, 0.8)]
  const text = check(plate, [square, a, b], p(0, 0, 5), 12)
  assert.equal(text.split('=FACE_BOUND(').length - 1, 4)
})
