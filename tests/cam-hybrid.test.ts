import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine, type CamJob } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const sample = (name: string) => readFileSync(new URL('../examples/cam/' + name, import.meta.url), 'utf8')
function coupon(): CamJob {
  return {
    machine: 'mill',
    stock: { width: 16, length: 8, depth: 6 },
    tool: { diameter: 1, flute: 7, feed: 300, plunge: 40, ball: true },
    clearance: 3,
    resolution: 0.125,
    review: true,
    operations: [
      {
        kind: 'hybrid',
        transition: 45,
        columns: 8,
        rows: 4,
        step_down: 5,
        step_over: 1,
        heights: Array.from({ length: 32 }, (_, i) => (i % 8 < 3 ? -5 : -2)),
      },
    ],
  }
}

test('steep X walls rotate the drives and tighten transverse pitch across both sides of the transition', () => {
  const request = coupon()
  const plan = engine.planCam(request)
  const passes = plan.path.moves.filter((m) => m.kind === 'plunge')
  // The 3 mm rise over 2 mm tile spacing needs ceil(sqrt(2² + 3²)) lanes per steep tile.
  const wall = passes.filter((m) => m.x > 4 && m.x < 8)
  assert.deepEqual(
    wall.map((m) => m.x),
    [4.25, 4.75, 5.25, 5.75, 6.25, 6.75, 7.25, 7.75],
  )
  assert.equal(passes.length, 24)
  for (const [i, m] of plan.path.moves.entries()) {
    if (m.kind !== 'cut') continue
    const prev = plan.path.moves[i - 1]
    if (m.x > 4 && m.x < 8) assert.equal(m.x, prev.x)
    else assert.equal(m.y, prev.y)
  }
  assert.equal(plan.surface!.hybrid!.steep, 8)
  assert.equal(plan.surface!.hybrid!.shallow, 16)
  assert.equal(plan.surface!.hybrid!.minimum_pitch, 0.5)
  assert.equal(plan.surface!.pitch, 1)
  assert.equal(plan.max_overcut, 0)
  assert.deepEqual(engine.replayCam(request, plan.path), plan)
  request.operations[0].transition = 65
  const shallow = engine.planCam(request)
  assert.equal(shallow.surface!.hybrid!.steep, 0)
  assert.equal(shallow.path.moves.filter((m) => m.kind === 'plunge').length, 8)
  assert.notEqual(plan.setup!.revision, shallow.setup!.revision)
})

test('a narrow Y ridge retains both steep faces even when its central difference is zero', () => {
  const job = coupon()
  job.operations[0].heights = Array.from({ length: 32 }, (_, i) => (Math.floor(i / 8) === 1 ? -2 : -5))
  const plan = engine.planCam(job)
  assert.equal(plan.surface!.hybrid!.steep, 12)
  assert.equal(plan.surface!.hybrid!.shallow, 2)
  assert.equal(plan.max_overcut, 0)
  assert.ok(plan.path.moves.every((m, i, moves) => m.kind !== 'cut' || m.y === moves[i - 1].y))
})

test('center windows clip paths on the original stock and preserve adjacent protected tiles', () => {
  for (const kind of ['parallel', 'guided', 'radial', 'hybrid']) {
    const job = coupon()
    const op = job.operations[0]
    op.kind = kind
    if (kind !== 'hybrid') delete op.transition
    if (kind === 'guided')
      op.points = [
        { x: 0, y: 0 },
        { x: 3, y: 4 },
      ]
    Object.assign(op, { x: 2.25, y: 1.5, width: 3.65, length: 4.75, scallop: 0.04, allowance: 0.1 })
    const result = engine.planCam(job)
    for (const p of result.path.moves) {
      if (p.kind !== 'plunge' && p.kind !== 'cut') continue
      assert.ok(p.x >= 2.25 - 1e-9 && p.x <= 5.9 + 1e-9 && p.y >= 1.5 - 1e-9 && p.y <= 6.25 + 1e-9)
      // The tall wall at x=6 lies entirely outside the selection.
      if (p.x > 5.5) assert.ok(p.z >= -1.9 - (0.5 - Math.sqrt(0.25 - (6 - p.x) ** 2)) - 1e-7)
    }
    assert.equal(result.max_overcut, 0)
    assert.ok(result.surface!.cusp <= 0.04 + 1e-8)
    assert.ok(result.removed > 10)
    assert.equal(result.heights[30 * 128 + 100], 0)
  }
})

test('hybrid mold finishing protects independent shallow and steep sections and records a real pitch reduction', () => {
  const project = readProject(sample('mold.bloodform'))
  const job: CamJob = JSON.parse(sample('mold.json'))
  Object.assign(job.operations[0], { kind: 'hybrid', transition: 35 })
  for (const angle of [15, 45]) {
    project.features[1].draft = angle
    const plan = engine.planCam(job, project.features)
    assert.ok(plan.surface!.hybrid!.steep > 0 && plan.surface!.hybrid!.shallow > 0)
    assert.ok(plan.surface!.hybrid!.minimum_pitch < plan.surface!.pitch)
    assert.equal(plan.unknown_cells, 0)
    let maxExcess = 0
    for (let r = 0; r < plan.rows; r++) {
      for (let c = 0; c < plan.columns; c++) {
        const x = (c + 0.5) / 4,
          y = (r + 0.5) / 4
        const edge = Math.max(0, Math.min(x - 1, 21 - x, y - 1, 13 - y))
        const nominal = -7 + Math.min(5, edge / Math.tan((angle * Math.PI) / 180))
        const extra = plan.heights[r * plan.columns + c] - nominal
        assert.ok(extra >= -1e-7)
        maxExcess = Math.max(maxExcess, extra)
      }
    }
    assert.ok(maxExcess < 4)
  }
})

test('invalid slope settings, collapsed or off-stock windows, excessive density and blocked drives fail closed', () => {
  const job = coupon()
  const run = (fields: object) => () =>
    engine.planCam({ ...job, operations: [{ ...job.operations[0], ...fields }] })
  for (const transition of [-1, 0, 90, 91, undefined]) assert.throws(run({ transition }), /transition/i)
  assert.throws(run({ kind: 'parallel' }), /transition/i)
  for (const window of [
    { width: 1 },
    { width: 1, x: 16, length: 2 },
    { x: 2 },
    { y: -1, width: 2, length: 2 },
  ])
    assert.throws(run(window), /window/i)
  assert.throws(run({ step_over: 0.001 }), /budget/i)
  assert.throws(run({ scallop: 0.5 }), /scallop/i)
  job.fixtures = [{ x: 4, y: 2, z: -1, width: 1, length: 1, height: 2 }]
  assert.throws(run({}), /fixture/i)
})
