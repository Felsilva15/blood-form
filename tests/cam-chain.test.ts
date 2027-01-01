import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const sample = readFileSync(new URL('../examples/cam/chain.json', import.meta.url), 'utf8')

test('directed arc boundaries generate the same reviewed pocket after segment reordering', () => {
  const result = engine.chainCam(sample)
  const input = JSON.parse(sample)
  input.segments.reverse()
  assert.deepEqual(engine.chainCam(JSON.stringify(input)), result)
  assert.equal(result.orientation, 'ccw')
  assert.ok(result.closed)
  assert.ok(Math.abs(result.area - (20 * 16 + 32 * Math.PI)) < 1)
  assert.ok(Math.abs(result.length - (56 + 8 * Math.PI)) < 0.1)
  assert.equal(result.report.heights[56 * 160 + 60], -3)
  assert.equal(result.report.max_overcut, 0)
  assert.deepEqual(engine.planCam(result.job), result.report)
  delete input.step_over
  for (const [mode, expected] of [
    ['inside', 8],
    ['outside', 4],
  ] as const) {
    input.mode = mode
    const profile = engine.chainCam(JSON.stringify(input))
    const cuts = profile.report.path.moves.filter((m) => m.kind === 'cut')
    assert.ok(Math.abs(Math.min(...cuts.map((m) => m.x)) - expected) < 1e-8)
  }
})

test('open cubic trace meets the requested error at independent curve samples', () => {
  const input = JSON.parse(sample)
  input.mode = 'trace'
  delete input.step_over
  input.segments = [
    {
      kind: 'bezier',
      start: { x: 6, y: 6 },
      c1: { x: 6, y: 22 },
      c2: { x: 30, y: 22 },
      end: { x: 30, y: 6 },
    },
    { kind: 'line', start: { x: 30, y: 6 }, end: { x: 30, y: 3 } },
  ].reverse()
  const result = engine.chainCam(JSON.stringify(input))
  assert.equal(result.orientation, 'open')
  assert.equal(result.closed, false)
  assert.deepEqual(result.points.at(-1), { x: 30, y: 3 })
  for (let i = 0; i <= 1000; i++) {
    const t = i / 1000
    const x = 6 + 24 * t * t * (3 - 2 * t)
    const y = 6 + 48 * t * (1 - t)
    let nearest = Infinity
    for (let j = 1; j < result.points.length; j++) {
      const a = result.points[j - 1],
        b = result.points[j]
      const dx = b.x - a.x,
        dy = b.y - a.y
      const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)))
      nearest = Math.min(nearest, Math.hypot(x - a.x - k * dx, y - a.y - k * dy))
    }
    assert.ok(nearest <= input.tolerance)
  }
  assert.ok(result.report.removed > 0)
  input.mode = 'inside'
  assert.throws(() => engine.chainCam(JSON.stringify(input)), /closed/)
})

test('gaps, ambiguity, crossing, unknown controls and unreachable walls fail before review', () => {
  const input = JSON.parse(sample)
  input.segments[0].start.x += 0.00001
  assert.throws(() => engine.chainCam(JSON.stringify(input)), /closed/)
  input.segments[0].start.x = 6
  input.segments.push(input.segments[1])
  assert.throws(() => engine.chainCam(JSON.stringify(input)), /branch/)
  input.segments.pop()
  input.tool.diameter = 20
  assert.throws(() => engine.chainCam(JSON.stringify(input)), /vanish/)
  assert.throws(() => engine.chainCam(sample.replace('"clockwise"', '"large_arc"')), /unsupported/)
  assert.throws(() => engine.chainCam(sample.replace('"depth": 3', '"depth": 1, "depth": 3')), /duplicate/)
  const [a, b, c, d] = input.segments.map((s: { start: { x: number; y: number } }) => s.start)
  input.tool.diameter = 4
  input.segments = [
    [a, c],
    [c, d],
    [d, b],
    [b, a],
  ].map(([start, end]) => ({ kind: 'line', start, end }))
  assert.throws(() => engine.chainCam(JSON.stringify(input)), /intersect/)
})
