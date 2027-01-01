import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const engine = await startEngine(readFileSync('src/bloodform.wasm'))

test('edited plate agrees with analytical stock, CAD, STEP and resumed operation review', (t) => {
  const part = readProject(readFileSync('examples/cam/linked-plate.bloodform', 'utf8'))
  const [blank, tray, pattern] = part.features
  const job = JSON.parse(part.manufacturing!.job)
  job.review = true
  Object.assign(job.tools[0], { stickout: 14, holder_length: 20, holder_diameter: 12 })
  Object.assign(job.tools[1], { stickout: 14, holder_length: 20, holder_diameter: 12 })
  const centers = [
    [6, 6],
    [54, 6],
    [54, 34],
    [6, 34],
  ]
  const holes = centers.map(([x, y], i) => ({
    ...pattern,
    name: 'Mount' + i,
    nx: 1,
    ny: 1,
    x: x - 30,
    y: y - 20,
  }))
  job.operations = [
    job.operations[0],
    ...holes.map(({ name }, i) => ({ ...job.operations[1], target: name, id: i + 2 })),
  ]
  const features = [blank, tray, ...holes]
  const inspect = (count: number, depth: number) => {
    const start = performance.now()
    const plan = engine.planCam(job, features)
    const elapsed = performance.now() - start
    const expected = (30 * 20 - (4 - Math.PI) * 4) * depth + count * Math.PI * 4 * 10
    assert.ok(plan.removed_min <= expected && expected <= plan.removed_max)
    assert.ok(Math.abs(plan.removed - expected) < expected * 0.01)
    assert.ok(Math.abs(plan.removed + plan.remaining - 24000) < 1e-6)
    const solid = engine.build(features)!
    assert.equal(solid.topology.shells, 1)
    assert.equal(solid.topology.euler, 2 - count * 2)
    // Faceted circular boundaries on this coupon. Even an inscribed 96-gon
    // loses less than 0.41 mm³ across four bores and four quarter-rounds.
    const polygonLoss = (4 * Math.PI - 192 * Math.sin(Math.PI / 48)) * (count * 10 + depth)
    assert.ok(Math.abs(solid.volume - (24000 - expected)) < polygonLoss)
    const restored = engine.build(readProject(engine.importStep(engine.step(solid))).features)!
    assert.equal(restored.topology.euler, solid.topology.euler)
    assert.ok(Math.abs(restored.volume - solid.volume) < 1e-6)
    assert.equal(plan.max_overcut, 0)
    assert.equal(plan.rest_mm3, 0)
    assert.equal(plan.unknown_cells, 0)
    assert.equal(plan.checkpoints.length, Math.floor(131072 / plan.heights.length))
    assert.ok(plan.warnings.some((w) => w.includes('Sparse checkpoints')))
    assert.deepEqual(engine.replayCam(job, plan.path, features, plan.checkpoints[0]).heights, plan.heights)
    t.diagnostic(
      JSON.stringify({
        count,
        depth,
        planMs: elapsed,
        moves: plan.path.moves.length,
        reportBytes: Buffer.byteLength(JSON.stringify(plan)),
        processPeakKiB: process.resourceUsage().maxRSS,
      }),
    )
    return plan
  }
  const first = inspect(4, 5)
  const previous = first.checkpoints[0]
  holes[0].x += 5
  holes[2].hidden = true
  assert.throws(() => engine.planCam(job, features), /Operation 4: Cut is suppressed/i)
  job.operations[3].suppressed = true
  tray.depth = 6
  const next = inspect(3, 6)
  assert.equal(next.heights[24 * 240 + 24], 0)
  assert.equal(next.heights[24 * 240 + 44], -10)
  assert.equal(next.heights[136 * 240 + 216], 0)
  assert.equal(next.heights[80 * 240 + 120], -6)
  assert.throws(() => engine.replayCam(job, next.path, features, previous), /checkpoint/)
  assert.throws(() => engine.planCam(job, [...features, { ...holes[1], x: 10 }]), /ambiguous|duplicate/i)
  for (const changed of [
    { ...job, origin: { x: 2, y: 0, z: 0 } },
    { ...job, tools: [{ ...job.tools[0], stickout: 13 }, job.tools[1]] },
    { ...job, operations: [...job.operations].reverse() },
  ]) {
    const refreshed = engine.planCam(changed, features)
    assert.notEqual(refreshed.setup?.revision, next.setup?.revision)
    assert.throws(
      () => engine.replayCam(changed, refreshed.path, features, next.checkpoints[0]),
      /checkpoint/,
    )
  }
})

test('batch and stock limits fail atomically at the boundary', () => {
  const job = readFileSync('examples/cam/shaft.json', 'utf8')
  const entries = Array.from({ length: 16 }, () => ({ job }))
  const run = () => engine.batchCam(JSON.stringify({ entries }))
  assert.equal(run().reports.length, 16)
  entries.push({ job })
  assert.throws(run, /1 to 16/)
  entries.pop()
  entries[15] = { job: '{}' }
  assert.throws(run, /Job 16/)
  const plate = JSON.parse(readFileSync('examples/cam/plate.json', 'utf8'))
  plate.resolution = 0.125
  assert.throws(() => engine.planCam(plate), /excessive simulation resolution/)
  assert.equal(engine.planCam(job).bands.length > 0, true)
})
