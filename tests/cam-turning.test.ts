import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const example = (ext: string) =>
  readFileSync(new URL('../examples/cam/turning-shaft.' + ext, import.meta.url), 'utf8')
const part = () => readProject(example('bloodform'))
const setup = () => JSON.parse(example('json'))
const exact = Math.PI * (192 * 10 + 156 * 8 + 112 * 12)

test('turned part, editable radial stations, tool change and independent annulus replay', () => {
  const { features } = part()
  const body = engine.build(features)!
  assert.equal(body.topology.shells, 1)
  assert.ok(Math.abs(body.analytic!.volume - (16 ** 2 * 30 * Math.PI - exact)) < 1e-7)
  const cat = engine.camTargets(features)
  assert.equal(cat.stock.radius, 12)
  assert.equal(cat.stock.depth, 30)
  assert.equal(cat.targets.length, 1)
  assert.equal(cat.targets[0].kind, 'turn-profile')
  assert.equal(cat.targets[0].target, 'Shaft')
  assert.equal(cat.targets[0].count, 3)
  const stored = JSON.parse(example('bloodform')).manufacturing
  const job = setup()
  assert.deepEqual(JSON.parse(stored.job), job)
  const plan = engine.planCam(job, features)
  assert.deepEqual(
    plan.tooling.map((t) => t.tool_id),
    [0, 2],
  )
  assert.ok(plan.clearance_min > 0)
  assert.ok(
    'turning_bound' in plan &&
      typeof plan.turning_bound === 'number' &&
      plan.turning_bound > 0 &&
      plan.turning_bound < 0.05,
  )
  assert.equal(plan.bands[0].outer, 8)
  assert.ok(Math.abs(plan.bands[0].length - 9.6) < 1e-9)
  assert.ok(plan.removed < exact && plan.removed_max >= exact)
  assert.deepEqual(engine.replayCam(stored.job, plan.path, features).bands, plan.bands)
  assert.equal(engine.camFrame(stored.job, plan, plan.path.moves.length - 1).tool.id, 2)
  features[2].width = 17
  const changed = engine.planCam(job, features)
  assert.equal(changed.bands[0].outer, 8.5)
  assert.throws(() => engine.replayCam(stored.job, plan.path, features))
  features[2].x = 1
  assert.throws(() => engine.planCam(job, features))
})

test('sharp turning matches every station and reversal preserves radius internally and diameter in the listing', () => {
  const job = setup()
  job.tools[0].nose_radius = 0
  const plan = engine.planCam(job, part().features)
  assert.deepEqual(
    plan.bands.map(({ outer, length }) => [outer, length]),
    [
      [8, 10],
      [10, 8],
      [12, 12],
      [16, 30],
    ],
  )
  assert.ok(Math.abs(plan.removed - exact) < 1e-7)
  assert.equal(plan.removed_min, plan.removed_max)
  const back = {
    ...job,
    flip: true,
    bands: plan.bands,
    operations: [{ id: 1, kind: 'turn', x: 14, length: 5, step_down: 1 }],
  }
  delete back.chuck
  const reversed = engine.planCam(back)
  assert.equal(reversed.bands[0].outer, 14)
  assert.equal(reversed.bands.at(-1)?.outer, 8)
  assert.match(reversed.preview, /START X40 Z4/)
  assert.match(reversed.preview, /X28 Z-5/)
  assert.ok(Math.abs(reversed.removed + reversed.remaining - plan.remaining) < 1e-7)
})

test('turned stock, pickup length, holder envelope and reach are checked before returning motion', () => {
  const job = setup()
  const { features } = part()
  job.chuck.advance = 11
  assert.throws(() => engine.planCam(job, features), /grip/)
  job.chuck.advance = 0
  job.chuck.front = -32
  assert.throws(() => engine.planCam(job, features), /holder.*jaw/)
  job.chuck.front = -40
  job.tool.flute = 24
  assert.throws(() => engine.planCam(job, features), /reach/)
  job.tool.flute = 36
  job.tool.stickout = 1
  assert.throws(() => engine.planCam(job, features), /holder.*stock/)
  job.tool.stickout = 12
  job.tools[0].nose_radius = 1.5
  assert.throws(() => engine.planCam(job, features), /tool/)
})
