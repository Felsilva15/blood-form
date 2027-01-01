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
    ['inside', 8.05],
    ['outside', 3.95],
  ] as const) {
    input.mode = mode
    const profile = engine.chainCam(JSON.stringify(input))
    assert.equal(profile.margin, input.tolerance)
    assert.equal(JSON.parse(profile.job).operations[0].allowance, 0.05)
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

const islands = readFileSync('examples/cam/chain-islands.json', 'utf8')
test('shuffled nested chains preserve a circular island and reopen an inner square well', () => {
  const q = JSON.parse(islands)
  const plan = () => engine.chainCam(JSON.stringify(q))
  const rough = plan()
  assert.deepEqual(
    rough.boundaries?.map((b) => [b.number, b.parent, b.level, b.orientation]),
    [
      [1, 0, 0, 'ccw'],
      [2, 3, 2, 'ccw'],
      [3, 1, 1, 'ccw'],
    ],
  )
  assert.ok(Math.abs(rough.net_area! - (52 ** 2 - 225 * Math.PI + 12 ** 2)) < 2)
  assert.equal(rough.report.heights[120 * 240 + 40], -3)
  assert.equal(rough.report.heights[120 * 240 + 80], 0)
  assert.equal(rough.report.heights[120 * 240 + 120], -3)
  q.islands[1].reverse()
  assert.deepEqual(plan(), rough)
  q.mode = 'inside'
  delete q.step_over
  const finish = plan()
  assert.equal(finish.report.path.moves.filter((m) => m.kind === 'plunge').length, 3)
  for (const audit of [rough, finish]) {
    assert.deepEqual(engine.planCam(audit.job), audit.report)
    const path = audit.report.path.moves
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      if (b.kind !== 'cut') continue
      const x = a.x - 30,
        y = a.y - 30,
        dx = b.x - a.x,
        dy = b.y - a.y
      const k = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy)))
      const distance = Math.hypot(x + k * dx, y + k * dy)
      // The entire 2 mm disk stays inside the square well or outside the true 15 mm radius.
      if (distance < 15)
        assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(x + dx), Math.abs(y + dy)) <= 4 + 1e-8)
      else assert.ok(distance >= 17 - 1e-8)
    }
  }
  q.mode = 'outside'
  assert.throws(plan, /inner|island/i)
  q.mode = 'inside'
  q.islands[0].pop()
  assert.throws(plan, /closed|gap/)
  q.islands[0] = JSON.parse(islands).segments
  assert.throws(plan, /intersect|unreachable|touch/)
  assert.throws(
    () => engine.chainCam(islands.replace('"clockwise":false', '"clockwise":true,"clockwise":false')),
    /duplicate/,
  )
})

test('inside and outside compensation protect a reentrant wall in either winding', () => {
  const q = JSON.parse(islands)
  delete q.step_over
  delete q.islands
  const vertices = [
    [8, 8],
    [52, 8],
    [52, 22],
    [28, 22],
    [28, 50],
    [8, 50],
  ]
  for (const shape of [vertices, vertices.toReversed()]) {
    q.segments = shape.map(([x, y], i) => {
      const [u, v] = shape[(i + 1) % shape.length]
      return { kind: 'line', start: { x, y }, end: { x: u, y: v } }
    })
    for (const mode of ['inside', 'outside']) {
      q.mode = mode
      const result = engine.chainCam(JSON.stringify(q))
      assert.deepEqual(engine.planCam(result.job), result.report)
      const moves = result.report.path.moves
      const cuts = moves.filter((m) => m.kind === 'cut')
      const extreme = mode === 'outside' ? 6 : 10
      assert.ok(Math.abs(Math.min(...cuts.map((m) => m.x)) - extreme) < 1e-5)
      for (let j = 1; j < moves.length; j++) {
        const a = moves[j - 1],
          b = moves[j]
        if (b.kind !== 'cut') continue
        for (let n = 0; n <= 100; n++) {
          const x = a.x + ((b.x - a.x) * n) / 100,
            y = a.y + ((b.y - a.y) * n) / 100
          if (mode === 'outside') {
            for (const [right, top] of [
              [52, 22],
              [28, 50],
            ])
              assert.ok(Math.hypot(Math.max(8 - x, x - right, 0), Math.max(8 - y, y - top, 0)) >= 2 - 1e-8)
          } else {
            assert.ok(x >= 10 - 1e-8 && y >= 10 - 1e-8 && x <= 50 + 1e-8 && y <= 48 + 1e-8)
            assert.ok(Math.hypot(Math.max(28 - x, 0), Math.max(22 - y, 0)) >= 2 - 1e-8)
          }
        }
      }
    }
  }
})

test('loop budgets, vanished wells, narrow webs and cylindrical fixture contact block the entire chain', () => {
  const q = JSON.parse(islands)
  const plan = () => engine.chainCam(JSON.stringify(q))
  const [well, circle] = q.islands
  q.islands = Array(16).fill(well)
  assert.throws(plan, /unsupported|15/)
  q.islands = [well, circle]
  q.tolerance = 0.0024
  assert.throws(plan, /256 chords/)
  q.tolerance = 0.05
  q.islands = [JSON.parse(JSON.stringify(well).replaceAll('24', '28').replaceAll('36', '32')), circle]
  assert.throws(plan, /unreachable/)
  q.islands = [JSON.parse(JSON.stringify(well).replaceAll('24', '22').replaceAll('36', '38')), circle]
  assert.throws(plan, /unreachable/)
  q.islands = [well, circle]
  q.fixtures = [
    { x: 8, y: 28, z: 0, width: 4, length: 4, height: 2, shape: 'cylinder', id: 31, role: 'locator' },
  ]
  assert.throws(plan, /cylinder locator, ID 31/)
  q.fixtures[0].x = 18
  const review = plan()
  assert.deepEqual(JSON.parse(review.job).fixtures[0], q.fixtures[0])
  assert.deepEqual(engine.planCam(review.job), review.report)
  q.islands[0][0].start.z = 0
  assert.throws(plan, /unsupported/)
})

test('a shallow cubic bulge remains protected even when a single chord meets tolerance', () => {
  const q = JSON.parse(islands)
  delete q.step_over
  delete q.islands
  q.tolerance = 1
  const shape = [
    [10, 10],
    [50, 10],
    [50, 24],
    [30, 24],
    [30, 44],
    [10, 44],
  ]
  q.segments = shape.map(([x, y], i) => {
    const [u, v] = shape[(i + 1) % shape.length]
    return { kind: 'line', start: { x, y }, end: { x: u, y: v } }
  })
  for (const mode of ['outside', 'inside']) {
    const direction = mode === 'outside' ? -1 : 1
    const y = 10 + direction * 0.8
    q.mode = mode
    Object.assign(q.segments[0], { kind: 'bezier', c1: { x: 20, y }, c2: { x: 40, y } })
    const result = engine.chainCam(JSON.stringify(q))
    assert.deepEqual(engine.planCam(result.job), result.report)
    const positions = result.report.path.moves
    for (let i = 1; i < positions.length; i++) {
      const a = positions[i - 1],
        b = positions[i]
      if (b.kind !== 'cut') continue
      for (let j = 0; j <= 100; j++) {
        const t = j / 100
        const u = 1 - t
        const x = 10 * u ** 3 + 60 * t * u ** 2 + 120 * t ** 2 * u + 50 * t ** 3
        const y = 10 + direction * 2.4 * u * t
        const dx = b.x - a.x,
          dy = b.y - a.y
        const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)))
        assert.ok(Math.hypot(x - a.x - k * dx, y - a.y - k * dy) >= 2 - 1e-8)
      }
    }
    assert.ok(Math.abs(result.margin! - 0.8) < 1e-8)
  }
})
