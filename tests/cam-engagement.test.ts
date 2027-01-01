import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine, type CamPlan } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const example = () => JSON.parse(readFileSync('examples/cam/adaptive-profile.json', 'utf8'))
type Pass = { x: number; end: number; y: number; z: number }

function strokes(p: CamPlan) {
  const rows: Pass[] = []
  for (const m of p.path.moves) {
    if (m.op !== 1) continue
    if (m.kind === 'plunge') rows.push({ x: m.x, end: m.x, y: m.y, z: m.z })
    if (m.kind === 'cut') {
      const q = rows.at(-1)!
      assert.equal(q.z, m.z)
      assert.equal(q.y, m.y)
      assert.ok(m.x > q.x)
      q.end = m.x
    }
  }
  return rows
}

// Independent oracle for a 4 mm cutter on the 0.25 mm grid. Enumerate all
// samples under each stroke, then sort their footprint intervals globally.
function measure(p: CamPlan, rows: Pass[]) {
  const stock = p.checkpoints[0].heights.slice()
  let cut = 0,
    angle = 0,
    high = 0,
    peak = 0,
    recut = 0,
    removed = 0,
    contacts = 0
  for (const { x, end, y, z } of rows) {
    const length = end - x
    cut += length
    const n = Math.ceil(4 * length)
    for (let k = 0; k < n; k++) {
      const center = x + ((k + 0.5) * length) / n
      let degrees = 0
      for (let bin = 0; bin < 24; bin++) {
        const a = ((bin + 0.5) * Math.PI) / 24
        const i = Math.floor(4 * (center + 2 * Math.sin(a)))
        const j = Math.floor(4 * (y + 2 * Math.cos(a)))
        if (stock[j * p.columns + i] > z) degrees += 7.5
      }
      peak = Math.max(peak, degrees)
      angle += (degrees * length) / n
      if (degrees > 90) high += length / n
    }
    const spans: number[][] = []
    for (let j = 0; j < p.rows; j++) {
      const v = (j + 0.5) / 4 - y
      if (Math.abs(v) > 2) continue
      for (let i = 0; i < p.columns; i++) {
        const u = (i + 0.5) / 4
        const delta = u - Math.min(end, Math.max(x, u))
        if (delta * delta + v * v > 4) continue
        const idx = j * p.columns + i
        if (stock[idx] <= z) {
          recut += 1 / 16
          continue
        }
        const half = Math.sqrt(4 - v * v)
        spans.push([Math.max(x, u - half), Math.min(end, u + half)])
        removed += (stock[idx] - z) / 16
        stock[idx] = z
      }
    }
    let last = -Infinity
    for (const [lo, hi] of spans.sort((a, b) => a[0] - b[0])) {
      if (lo > last + 1e-8) contacts++
      last = Math.max(last, hi)
    }
  }
  return {
    entries: rows.length,
    reentries: Math.max(0, contacts - 1),
    cut_mm: cut,
    peak_degrees: peak,
    mean_degrees: cut ? angle / cut : 0,
    above_target_mm: high,
    recut_mm2: recut,
    removed_mm3: removed,
  }
}

function compare(actual: ReturnType<typeof measure>, expected: ReturnType<typeof measure>) {
  for (const k of Object.keys(expected) as (keyof typeof expected)[]) {
    assert.ok(Math.abs(actual[k] - expected[k]) < 1e-7, k + ' was ' + actual[k] + ', expected ' + expected[k])
  }
}

test('adaptive rectangular pocket compares with a fixed-step raster on identical starting stock', () => {
  const job = example()
  const op = job.operations[1]
  delete op.points
  Object.assign(op, { x: 4, y: 4, width: 32, length: 22, allowance: 0 })
  const plan = engine.planCam(job)
  const report = plan.engagement![0]
  const actual = strokes(plan)
  const control = [6, 9.5, 13, 16.5, 20, 23.5, 24].map((y) => ({ x: 6, end: 34, y, z: -2.5 }))
  compare(report.measured, measure(plan, actual))
  compare(report.fixed, measure(plan, control))
  assert.ok(report.measured.mean_degrees < report.fixed.mean_degrees)
  assert.ok(report.measured.reentries > report.fixed.reentries)
  assert.ok(report.measured.recut_mm2 > report.fixed.recut_mm2)
  assert.ok(report.measured.removed_mm3 >= report.fixed.removed_mm3)
  assert.equal(report.measured.removed_mm3, plan.removed - plan.checkpoints[0].removed)
  assert.equal(report.peak_degrees, 180)
  assert.equal(report.limited, true)
  assert.ok(report.measured.above_target_mm > 0)
  assert.equal(plan.max_overcut, 0)
})

test('uneven adaptive profile keeps a protected notch and compares disjoint chord re-entries', () => {
  const job = example()
  const plan = engine.planCam(job)
  const report = plan.engagement![0]
  const actual = strokes(plan)
  compare(report.measured, measure(plan, actual))
  assert.ok(report.measured.reentries > 0)
  assert.ok(report.measured.mean_degrees < report.fixed.mean_degrees)
  assert.ok(report.measured.recut_mm2 > 0)
  assert.equal(plan.max_overcut, 0)
  assert.equal(plan.heights[80 * 160 + 80], 0)
  for (const row of actual) {
    const horizontal = Math.max(0, 16 - row.end, row.x - 24)
    const vertical = Math.max(0, 14 - row.y)
    assert.ok(Math.hypot(horizontal, vertical) >= 2.25 - 1e-8)
  }
  const ys = [...new Set(actual.map((q) => q.y))]
  const pitches = ys.slice(1).map((v, i) => v - ys[i])
  assert.ok(pitches.some((d) => d <= 0.5) && pitches.some((d) => d >= 0.875))
  assert.ok(report.measured.above_target_mm < report.fixed.above_target_mm)
  const control: Pass[] = []
  const r = 2.25 + 1e-7
  for (let i = 0; i <= 5; i++) {
    const y = Math.min(26 - r - 1e-7, 4 + r + 1e-7 + 3.5 * i)
    const dx = Math.sqrt(Math.max(0, r * r - Math.max(0, 14 - y) ** 2))
    if (dx === 0) control.push({ x: 4 + r, end: 36 - r, y, z: -2.5 })
    else {
      control.push({ x: 4 + r, end: 16 - dx, y, z: -2.5 })
      control.push({ x: 24 + dx, end: 36 - r, y, z: -2.5 })
    }
  }
  compare(report.fixed, measure(plan, control))
  job.operations[1].points.reverse()
  const reverse = engine.planCam(job)
  assert.deepEqual(reverse.heights, plan.heights)
  assert.deepEqual(reverse.engagement, plan.engagement)
})

test('adaptive profiles reject unreachable necks and malformed or competing boundaries', () => {
  const job = example()
  job.operations[1].width = 32
  assert.throws(() => engine.planCam(job), /boundary|pocket|region/i)
  delete job.operations[1].width
  job.operations[1].points[4].x = 18
  job.operations[1].points[3].x = 18
  assert.throws(() => engine.planCam(job), /unreachable/i)
  job.operations[1].points[4] = job.operations[1].points[3]
  assert.throws(() => engine.planCam(job), /repeated|degenerate/i)
})

test('the fixed-step control cannot replace replayed stock or clearance checks', () => {
  const job = example()
  const p = engine.planCam(job)
  const replay = engine.replayCam(job, p.path, [], p.checkpoints[0])
  assert.deepEqual(replay.engagement, p.engagement)
  assert.deepEqual(replay.heights, p.heights)
  assert.equal(p.engagement![0].measured.removed_mm3, p.removed - p.checkpoints[0].removed)
  assert.notEqual(p.engagement![0].fixed.removed_mm3, p.removed - p.checkpoints[0].removed)
  const stale = p.checkpoints[0]
  job.operations[1].engagement = 100
  assert.throws(() => engine.replayCam(job, engine.planCam(job).path, [], stale), /checkpoint/i)
  job.fixtures = [{ x: 28, y: 20, z: -1, width: 2, length: 2, height: 3 }]
  assert.throws(() => engine.planCam(job), /fixture/i)
})

test('rest and fixed clearing revisit different areas at matching final volume', () => {
  const p = engine.planCam(readFileSync('examples/cam/cleanup.json', 'utf8'))
  const e = p.engagement![0]
  assert.equal(e.measured.removed_mm3, 81)
  assert.equal(e.measured.removed_mm3, e.fixed.removed_mm3)
  assert.ok(e.measured.recut_mm2 < e.fixed.recut_mm2 / 10)
  assert.equal(e.measured.above_target_mm, 0)
  assert.equal(e.limited, false)
})
