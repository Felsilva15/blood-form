import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine, type CamJob } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const project = readProject(
  readFileSync(new URL('../examples/cam/nested-plate.bloodform', import.meta.url), 'utf8'),
)
const job = () => engine.readCamJob(project.manufacturing!.job)
const loop = (a: number, b: number) => [
  { x: a, y: a },
  { x: b, y: a },
  { x: b, y: b },
  { x: a, y: b },
]

test('nested CAD and manual loops protect an annulus through roughing and independent wall passes', () => {
  const linked = job()
  const plate = engine.build(project.features)!
  const volume = 60 * 60 * 10 - (56 * 56 - 32 * 32 + 10 * 10) * 3
  assert.equal(plate.topology.shells, 1)
  assert.ok(Math.abs(plate.volume - volume) < 1e-6)
  const result = engine.planCam(linked, project.features)
  const inner = loop(25, 35),
    island = loop(14, 46)
  const manual: CamJob = {
    ...linked,
    operations: linked.operations.map((op, i) => ({
      ...op,
      target: '',
      kind: i ? 'finish' : 'region',
      depth: 3,
      points: loop(2, 58).reverse(),
      islands: [island.reverse(), inner],
    })),
  }
  assert.deepEqual(engine.planCam(manual).heights, result.heights)
  const cuts = result.path.moves
  assert.equal(cuts.filter((m) => m.kind === 'plunge' && m.op === 1).length, 3)
  for (const [i, m] of cuts.entries()) {
    if (m.kind !== 'cut') continue
    const a = cuts[i - 1]
    for (let j = 0; j <= 12; j++) {
      const x = a.x + ((m.x - a.x) * j) / 12
      const y = a.y + ((m.y - a.y) * j) / 12
      const delta = Math.max(Math.abs(x - 30), Math.abs(y - 30))
      const reach = m.op === 0 ? 2.5 : 2
      // A disk must fit inside the square well or entirely outside the square island.
      if (delta < 5) assert.ok(delta + reach <= 5 + 1e-8)
      else {
        assert.ok(delta + reach <= 28 + 1e-8)
        assert.ok(
          Math.hypot(Math.max(0, Math.abs(x - 30) - 16), Math.max(0, Math.abs(y - 30) - 16)) >= reach - 1e-8,
        )
      }
    }
  }
  const resized = structuredClone(project.features)
  resized[3].width = 4.5
  assert.throws(() => engine.planCam(linked, resized), /unreachable/i)
})

test('finish rejects unreachable leads, vanishing recesses and conflicting loops', () => {
  const linked = job()
  for (const lead of [-1, 0, 500]) {
    linked.operations[1].lead = lead
    assert.throws(() => engine.planCam(linked, project.features), /lead/i)
  }
  const manual = job()
  manual.operations = [
    { id: 1, kind: 'finish', depth: 3, step_down: 2, lead: 1, x: 3, y: 3, width: 50, length: 40 },
  ]
  const approach = engine.planCam(manual).path.moves
  assert.ok(approach.some((m) => m.kind === 'plunge' && Math.abs(m.y - 6) < 1e-6))
  manual.operations[0].kind = 'pocket'
  assert.throws(() => engine.planCam(manual), /lead/i)
  manual.operations = [
    {
      id: 1,
      kind: 'region',
      depth: 3,
      step_down: 3,
      step_over: 2,
      points: loop(2, 58),
      islands: [loop(14, 46), loop(28.5, 31.5)],
    },
  ]
  assert.throws(() => engine.planCam(manual), /unreachable/i)
  manual.operations[0].islands = [loop(14, 46), loop(15, 42)]
  assert.throws(() => engine.planCam(manual), /unreachable/i)
})

test('concave finish wraps the protected corner without entering the missing quadrant', () => {
  const plate = job()
  const points = [
    { x: 2, y: 2 },
    { x: 58, y: 2 },
    { x: 58, y: 30 },
    { x: 30, y: 30 },
    { x: 30, y: 58 },
    { x: 2, y: 58 },
  ]
  plate.operations = [{ id: 1, kind: 'finish', depth: 3, step_down: 3, points, lead: 1 }]
  const moves = engine.planCam(plate).path.moves
  assert.ok(moves.length > 20)
  for (const [i, m] of moves.entries()) {
    if (m.kind !== 'cut') continue
    const a = moves[i - 1]
    for (let j = 0; j <= 12; j++) {
      const x = 30 - a.x - ((m.x - a.x) * j) / 12,
        y = 30 - a.y - ((m.y - a.y) * j) / 12
      assert.ok(Math.hypot(Math.max(x, 0), Math.max(y, 0)) >= 2 - 1e-8)
      if (x > 0 && y > 0 && x < 2 && y < 2) assert.ok(Math.hypot(x, y) <= 2.002001)
    }
  }
})

test('review maps every move to its checked setup, tool and CAD revision without treating islands as rest stock', () => {
  const input = { ...job(), review: true }
  const plan = engine.planCam(input, project.features)
  const saved = engine.camRevision(input, project.features, true)
  assert.equal(plan.setup?.revision, [saved.algorithm, saved.inputs, saved.design].join('-'))
  assert.equal(plan.residuals[120 * 240 + 72], 0)
  assert.ok(plan.rest_mm3 > 0 && plan.rest_mm3 < 30)
  assert.equal(plan.unknown_cells, 0)
  assert.equal(plan.max_overcut, 0)
  let position = 0
  for (const event of plan.tooling) {
    assert.equal(event.at, position)
    assert.equal(event.tool_id, input.operations[event.op].tool_id)
    assert.equal(event.operation_id, input.operations[event.op].id)
    assert.equal(plan.path.moves[event.at].z, input.clearance)
    assert.equal(plan.path.moves[event.end_at].z, input.clearance)
    assert.ok(event.end_at > event.at)
    while (position < event.end_at) assert.equal(plan.path.moves[++position].op, event.op)
  }
  assert.equal(position, plan.path.moves.length - 1)
  const resume = engine.replayCam(input, plan.path, project.features, plan.checkpoints[0])
  assert.deepEqual(resume.heights, plan.heights)
  input.operations[1].lead = 2
  const next = engine.planCam(input, project.features)
  assert.throws(
    () => engine.replayCam(input, next.path, project.features, plan.checkpoints[0]),
    /checkpoint/i,
  )
})
