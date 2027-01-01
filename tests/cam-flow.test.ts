import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine, type CamJob } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
function strip(
  kind: string,
  xy: number[][] = [
    [1, 1],
    [6, 3],
    [13, 1],
    [1, 5],
    [6, 7],
    [13, 5],
  ],
): CamJob {
  return {
    machine: 'mill',
    stock: { width: 14, length: 8, depth: 4 },
    clearance: 3,
    resolution: 0.125,
    review: true,
    tool: { diameter: 1, flute: 6, feed: 240, plunge: 65, ball: true },
    operations: [
      {
        kind,
        points: xy.map(([x, y]) => ({ x, y })),
        columns: 2,
        rows: 2,
        heights: [-1, -3, -3, -1],
        step_over: 1,
        step_down: 3,
      },
    ],
  }
}

test('two bent guides bound connected isoparametric blends with uniform pair fractions', () => {
  const job = strip('blend')
  const result = engine.planCam(job)
  assert.equal(result.max_overcut, 0)
  const passes = result.path.moves.filter((m) => m.kind === 'plunge')
  assert.equal(passes.length, 5)
  let row = -1
  let knees = 0
  for (const m of result.path.moves) {
    if (m.kind === 'plunge') row += 1
    if (m.kind !== 'cut' && m.kind !== 'plunge') continue
    const y = m.x <= 6 ? 1 + ((m.x - 1) * 2) / 5 : 3 - ((m.x - 6) * 2) / 7
    assert.ok(Math.abs(m.y - y - row) < 1e-8)
    if (m.x === 6) knees++
  }
  assert.equal(knees, 5)
  assert.equal(result.surface!.pitch, 1)
  assert.deepEqual(engine.replayCam(job, result.path), result)
})

test('transverse flowline tracks all rulings once and bounds spacing along either rail', () => {
  const job = strip('crossflow')
  const result = engine.planCam(job)
  assert.equal(result.max_overcut, 0)
  const lanes = result.path.moves.filter((m) => m.kind === 'plunge')
  assert.equal(lanes.length, 1 + Math.ceil(Math.sqrt(29)) + Math.ceil(Math.sqrt(53)))
  assert.equal(lanes.filter((p) => p.x === 6).length, 1)
  let longest = 0
  for (let i = 1; i < lanes.length; i++) {
    const p = lanes[i - 1],
      q = lanes[i]
    const d = (q.x - p.x) * Math.hypot(1, q.x <= 6 ? 2 / 5 : 2 / 7)
    longest = Math.max(longest, d)
    assert.ok(d > 0 && d <= 1)
  }
  assert.ok(Math.abs(result.surface!.pitch - longest) < 1e-8)
  let lane = -1
  for (const m of result.path.moves) {
    if (m.kind === 'plunge') lane += 1
    if (m.kind !== 'cut') continue
    const p = lanes[lane]
    const y = p.x <= 6 ? 1 + ((p.x - 1) * 2) / 5 : 3 - ((p.x - 6) * 2) / 7
    assert.equal(m.x, p.x)
    assert.ok(m.y >= y - 1e-8 && m.y <= y + 4 + 1e-8)
  }
  job.operations[0].scallop = 0.03
  const finer = engine.planCam(job)
  assert.ok(finer.surface!.cusp <= 0.03 + 1e-8)
  assert.ok(finer.path.moves.length > result.path.moves.length)
})

test('ordered guide pairs reject odd counts, singular cells, local folds and nonlocal wraps', () => {
  for (const kind of ['blend', 'crossflow']) {
    const check = (xy: number[][]) => () => engine.planCam(strip(kind, xy))
    assert.throws(
      check([
        [1, 1],
        [6, 3],
        [13, 1],
        [1, 5],
        [6, 7],
      ]),
      /pairs|guides/,
    )
    assert.throws(
      check([
        [1, 1],
        [6, 3],
        [13, 1],
        [1, 5],
        [6, 3],
        [13, 5],
      ]),
      /cross|collapse|fold/,
    )
    assert.throws(
      check([
        [1, 1],
        [6, 3],
        [2, 1],
        [1, 5],
        [6, 7],
        [2, 5],
      ]),
      /fold/,
    )
    // Convex, equally oriented cells wind back to the first ruling.
    assert.throws(
      check([
        [3, 0],
        [11, 0],
        [11, 8],
        [3, 8],
        [3, 0],
        [5, 2],
        [9, 2],
        [9, 6],
        [5, 6],
        [5, 2],
      ]),
      /overlap|wrap/,
    )
  }
})

test('unequal rails interpolate across a bent seam and respect the longer rail at every station', () => {
  const req: CamJob = JSON.parse(
    readFileSync(new URL('../examples/cam/flowlines.json', import.meta.url), 'utf8'),
  )
  const op = req.operations[0]
  op.heights = Array.from({ length: 44 * 28 }, () => -2)
  const result = engine.planCam(req)
  const lanes = result.path.moves.filter((m) => m.kind === 'plunge')
  const pitch = 2 * Math.sqrt(0.045 * (2 - 0.045))
  const steps = Math.ceil(Math.sqrt(11 ** 2 + 3 ** 2) / pitch)
  assert.equal(lanes.length, 2 * steps + 1)
  let lane = -1
  for (const m of result.path.moves) {
    if (m.kind === 'plunge') lane++
    if (m.kind !== 'cut' && m.kind !== 'plunge') continue
    const u = (lane % steps) / steps
    const first = lane < steps
    const a = first ? [1 + 9 * u, 1 + 3 * u] : lane === 2 * steps ? [21, 1] : [10 + 11 * u, 4 - 3 * u]
    const b = first ? [2 + 11 * u, 10 + 3 * u] : lane === 2 * steps ? [20, 10] : [13 + 7 * u, 13 - 3 * u]
    const v = (m.y - a[1]) / (b[1] - a[1])
    assert.ok(v >= -1e-8 && v <= 1 + 1e-8)
    assert.ok(Math.abs(m.x - (a[0] + v * (b[0] - a[0]))) < 1e-7)
  }
})
