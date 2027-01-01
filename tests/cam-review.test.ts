import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const example = async (name: string) =>
  JSON.parse(await readFile(new URL('../examples/cam/' + name + '.json', import.meta.url), 'utf8'))

test('CAD plate stock review survives a restart with two tools and rejects stale evidence', async () => {
  const job = await example('plate')
  job.review = true
  job.version = 1
  job.tools = [{ ...job.tool, id: 7, feed: 220, plunge: 65 }]
  job.operations = [
    { kind: 'pocket', id: 12, target: 'Tray', step_down: 2, step_over: 2 },
    { kind: 'drill', id: 15, tool_id: 7, target: 'Mounts', step_down: 4 },
  ]
  const part = [
    feature({ name: 'Blank', width: 60, length: 40, depth: 10, x: 30, y: 20 }),
    feature({
      name: 'Tray',
      reference: 1,
      cut: true,
      width: 30,
      length: 20,
      depth: 5,
      x: 30,
      y: 20,
      radius: 2,
    }),
    feature({
      name: 'Mounts',
      reference: 1,
      cut: true,
      shape: 1,
      width: 4,
      x: 30,
      y: 20,
      through: true,
      nx: 2,
      ny: 2,
      dx: 48,
      dy: 28,
    }),
  ]
  const report = engine.planCam(job, part)
  assert.equal(report.checkpoints.length, 2)
  assert.equal(report.max_overcut, 0)
  assert.equal(report.rest_mm3, 0)
  assert.equal(report.unknown_cells, 0)
  assert.equal(report.setup?.job.operations[1].target, 'Mounts')
  const first = report.checkpoints[0]
  const hole = 24 * 240 + 24
  assert.equal(first.heights[hole], 0)
  assert.equal(report.heights[hole], -10)
  const start = engine.camFrame(job, report, 0)
  assert.equal(start.heights[80 * 240 + 120], 0)
  const middle = engine.camFrame(job, report, first.at)
  assert.deepEqual(middle.heights, first.heights)
  const end = engine.camFrame(job, report, report.path.moves.length - 1)
  assert.equal(end.tool.id, 7)
  assert.deepEqual(end.heights, report.heights)
  assert.throws(() => engine.camFrame(job, report, report.path.moves.length), /frame/)
  const resumed = engine.replayCam(job, report.path, part, first)
  assert.deepEqual(resumed.heights, report.heights)
  assert.equal(resumed.removed, report.removed)
  const stale = structuredClone(first)
  stale.heights[0] = -4
  assert.throws(() => engine.replayCam(job, report.path, part, stale), /checkpoint/)
  const moved = structuredClone(job)
  moved.fixtures[0].x += 2
  assert.throws(() => engine.replayCam(moved, report.path, part, first), /checkpoint/)
  const corrupt = structuredClone(report.path)
  corrupt.moves[1].x += 0.25
  assert.throws(() => engine.replayCam(job, corrupt, part), /move 1/)
  part[1].depth = 4
  const edited = engine.planCam(job, part)
  assert.notEqual(edited.setup?.revision, report.setup?.revision)
  assert.throws(() => engine.replayCam(job, edited.path, part, first), /checkpoint/)
})

test('a wider holder reaches a fixture that the cutting cylinder clears', async () => {
  const job = await example('plate')
  job.review = true
  job.near = 0.6
  job.tool = { ...job.tool, flute: 10, stickout: 12, holder_diameter: 12, holder_length: 20 }
  job.fixtures = [{ x: 60.5, y: 6, z: 2, width: 1, length: 2, height: 1 }]
  const report = engine.planCam(job)
  assert.equal(report.clearance_min, 0.5)
  assert.match(report.clearance_pair, /holder.*fixture 1/)
  assert.ok(report.warnings.some((item) => item.includes('near miss')))
  job.fixtures[0].x = 60
  assert.throws(() => engine.planCam(job), /move .*holder.*fixture 1/)
  delete job.tool.holder_diameter
  delete job.tool.holder_length
  delete job.tool.stickout
  assert.ok(engine.planCam(job).warnings.some((item) => item.includes('Holder unchecked')))
})

test('turning replay matches analytical sections and adds intermediate frames', async () => {
  const job = await example('shaft')
  job.review = true
  const report = engine.planCam(job)
  assert.equal(report.comparison, 'turning replay')
  assert.deepEqual(report.turning_changes[0].bands, [{ z: 0, length: 60, outer: 16, inner: 0 }])
  assert.deepEqual(report.turning_changes.at(-1)?.bands, report.bands)
  assert.deepEqual(engine.camFrame(job, report, 0).bands, report.turning_changes[0].bands)
  assert.deepEqual(engine.camFrame(job, report, report.path.moves.length - 1).bands, report.bands)
  assert.deepEqual(engine.replayCam(job, report.path).bands, report.bands)
})

test('headless batch evaluation is deterministic and fails atomically', async () => {
  const entries = [
    { job: JSON.stringify(await example('shaft')) },
    { job: JSON.stringify(await example('plate')) },
  ]
  const batch = engine.batchCam(JSON.stringify({ entries }))
  assert.deepEqual(
    batch.reports,
    entries.map(({ job }) => engine.planCam(job)),
  )
  entries[1].job = '{}'
  assert.throws(() => engine.batchCam(JSON.stringify({ entries })), /Job 2/)
  assert.throws(() => engine.batchCam('{"entries":[],"entries":[]}'))
})
