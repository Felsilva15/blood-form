import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine, type CamPlan } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const coupon = () => JSON.parse(readFileSync(new URL('../examples/cam/crest.json', import.meta.url), 'utf8'))

test('actual flat cusp, integrated stock and area above a setting fit the window bounds', () => {
  const job = coupon()
  job.stock.width = 8
  job.resolution = 0.25
  job.operations = [
    {
      id: 1,
      kind: 'parallel',
      columns: 1,
      rows: 1,
      heights: [-2],
      allowance: 0.25,
      step_over: 1,
      step_down: 2,
      scallop: 0.135,
    },
  ]
  const report = engine.planCam(job)
  const b = report.surface!.bounds!
  const cusp = 1 - Math.sqrt(0.75)
  // Integrate 1 - sqrt(1-y²) from -1/2 to 1/2 for each unit pitch.
  const volume = 48 * (1 - 0.5 * Math.sqrt(0.75) - Math.asin(0.5))
  assert.ok(report.max_rest - 0.25 < cusp - 0.05)
  assert.ok(b.crest_min <= cusp && b.crest_max >= cusp && b.crest_max - b.crest_min < 1e-6)
  assert.ok(b.volume_min <= volume && volume <= b.volume_max)
  assert.equal(b.above_max, 0)
  assert.equal(b.missed_max, 0)
  assert.equal(b.area, 48)
  assert.deepEqual(engine.replayCam(job, report.path, [], report.checkpoints[0]).surface, report.surface)
  const legacy = engine.planCam({ ...job, review: false })
  assert.deepEqual(legacy.path, report.path)
  assert.deepEqual(legacy.heights, report.heights)
  assert.equal(legacy.surface!.bounds, undefined)
})

test('steep-to-shallow coupon bounds the section at a three millimetre wall', () => {
  const job = coupon()
  const plan = engine.planCam(job)
  const stats = plan.surface!
  const b = stats.bounds!
  assert.ok(stats.hybrid!.steep > 0 && stats.hybrid!.shallow > 0)
  assert.ok(stats.cusp < b.scallop && b.crest_min > 2.99 && b.crest_max < 3.001)
  // At the lower terrace's right limit X=6 the nearest low lane is
  // X=5.75. It is constrained by the high terrace at Z=-1. Include
  // the planner's 1e-7 mm inward contact guard on the support point.
  const lane = plan.path.moves.find((m) => m.kind === 'cut' && m.x === 5.75 && m.z < -1)!
  const z = -2 + Math.sqrt(1 - (0.25 - 1e-7) ** 2)
  assert.ok(Math.abs(lane.z - z) < 1e-8)
  const limit = z + 1 - Math.sqrt(1 - 0.25 ** 2) + 4
  assert.ok(b.crest_min <= limit && b.crest_max >= limit)
  assert.equal(b.area, 61.8125)
  assert.equal(b.missed_max, 0)
  assert.equal(b.tiles[2], '4')
  assert.ok(b.x <= 6 && b.x + b.width >= 6)
  assert.ok(b.above_min > 3 && b.above_max < 8)
  job.resolution = 0.25
  const coarse = engine.planCam(job).surface!.bounds!
  assert.ok(coarse.crest_max > b.crest_max && coarse.above_max > b.above_max)
})

// Distance from a downward vertical ray at a query point to a segment
// swept by the ball centre. The active squared distance is one of two
// quadratics, with equal derivative at their join. A minimum is at a
// clamped 3D projection, a clamped XY projection or an endpoint.
function covered(plan: CamPlan, x: number, y: number, z: number) {
  const { moves } = plan.path
  for (let k = 1; k < moves.length; k++) {
    const a = moves[k - 1],
      b = moves[k]
    if (b.kind === 'rapid') continue
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z
    const u = x - a.x,
      v = y - a.y,
      w = z - a.z - 1
    const span = dx * dx + dy * dy,
      dot = u * dx + v * dy
    for (const f of [0, 1, span ? dot / span : 0, (dot + w * dz) / (span + dz * dz)]) {
      const t = Math.max(0, Math.min(1, f))
      if ((u - dx * t) ** 2 + (v - dy * t) ** 2 + Math.max(0, t * dz - w) ** 2 <= 1) return true
    }
  }
  return false
}

test('independent swept sphere sections bracket a change of slope in both raster directions', () => {
  const job = coupon()
  job.operations[0].kind = 'parallel'
  delete job.operations[0].transition
  for (const reversed of [false, true]) {
    if (reversed) job.operations[0].heights.reverse()
    const plan = engine.planCam(job)
    const b = plan.surface!.bounds!
    assert.ok(plan.path.moves.some((m, i, moves) => m.kind === 'cut' && m.z !== moves[i - 1].z))
    for (const y of [0.125, 0.601, 1.458, 3.117, 5.875]) {
      for (let i = 0; i <= 128; i++) {
        const x = 4.005 + i / 32
        const target = x < 6 !== reversed ? -4 : -1
        assert.equal(covered(plan, x, y, target - 1e-6), false)
        if (target + b.crest_max < 0) assert.ok(covered(plan, x, y, target + b.crest_max + 1e-6))
      }
    }
  }
})

test('a clipped flat reference section includes an inaccessible groove and a narrow missed strip', () => {
  const job = coupon()
  job.stock.length = 4
  Object.assign(job.tool, { ball: false, diameter: 2.5 })
  Object.assign(job.operations[0], {
    heights: [-3, -3, 0, -3, 0, -3],
    step_over: 0.5,
    step_down: 3,
    width: 8,
    length: 3.75,
  })
  delete job.operations[0].scallop
  const plan = engine.planCam(job)
  const b = plan.surface!.bounds!
  assert.equal(b.area, 30)
  assert.equal(b.tiles[3], '6')
  assert.equal(b.tiles[5], '0')
  // The final full-length lane reaches X=2.625+1.25. No centre can
  // enter the separate two millimetre groove between stock-height ribs.
  const cutting = plan.path.moves.filter((m) => m.kind === 'cut')
  assert.equal(Math.max(...cutting.map((m) => m.x)), 2.625)
  const missed = (2 + 4 - 2.625 - 1.25) * 3.75
  assert.ok(b.missed_min <= missed && missed <= b.missed_max)
  assert.ok(b.volume_min <= 3 * missed && 3 * missed <= b.volume_max)
  assert.ok(b.missed_min > 7.49 && b.missed_max < 8.44)
  assert.ok(plan.warnings.some((w) => w.includes('untouched')))
  job.operations[0].width = 12
  assert.throws(() => engine.planCam(job), /window/)
})

test('a bounded refinement run discards partial witnesses and retains independent stock envelopes', () => {
  const job = coupon()
  job.stock.width = 8
  Object.assign(job.tool, { diameter: 8, ball: false })
  job.resolution = 0.04
  job.operations = [
    { id: 1, kind: 'parallel', columns: 1, rows: 1, heights: [-2], step_down: 1, step_over: 0.4 },
  ]
  const plan = engine.planCam(job)
  const b = plan.surface!.bounds!
  assert.equal(b.refined, false)
  assert.equal(b.crest_min, 0)
  assert.equal(b.missed_max, 0)
  assert.ok(b.crest_max >= 0 && b.crest_max < 1e-6)
  assert.ok(plan.warnings.some((w) => w.includes('refinement budget')))
})

test('a window beginning at a decimal tile seam excludes the low terrace but retains real overlaps', () => {
  const job = coupon()
  Object.assign(job.stock, { width: 10, length: 2 })
  const op = {
    id: 1,
    kind: 'parallel',
    columns: 25,
    rows: 1,
    heights: [-4, -4, -4, ...Array(22).fill(-1)],
    x: 1.2,
    y: 0,
    width: 8,
    length: 2,
    step_over: 0.5,
    step_down: 2,
    scallop: 0.05,
  }
  job.operations = [op]
  // The first three 0.4 mm tiles lie entirely outside this window.
  // Both floating point representations must agree on the flat crest.
  for (const x of [1.2, (3 * 10) / 25, 3 * (10 / 25)]) {
    op.x = x
    const b = engine.planCam(job).surface!.bounds!
    const flat = 1 - Math.sqrt(1 - 0.25 ** 2)
    assert.ok(b.crest_min <= flat && b.crest_max >= flat && b.crest_max < 0.05)
    assert.equal(b.tiles.slice(0, 3), '000')
    assert.equal(b.above_max, 0)
  }
  // This strip is narrower than the general geometry tolerance, yet
  // thousands of floating point increments wider than the seam error.
  op.x = 1.2 - 5e-12
  const strip = engine.planCam(job).surface!.bounds!
  assert.equal(strip.tiles[2], '4')
  assert.ok(strip.crest_min > 2.99)
  assert.ok(strip.above_min > 0 && strip.above_max < 2e-11)
})
