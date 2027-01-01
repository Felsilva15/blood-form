import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(await readFile('src/bloodform.wasm'))
const plate = await readFile('examples/cam/plate.json', 'utf8')

test('cutting data applies only to the selected operation and material', () => {
  const job = engine.readCamJob(plate)
  const baseline = engine.planCam(job)
  job.material = '6061-T6'
  job.operations[0].cutting = { feed: 210, material: '6061-T6' }
  job.operations[1].cutting = { plunge: 45 }
  const saved = engine.readCamJob(JSON.stringify(job))
  const plan = engine.planCam(saved)
  assert.equal(saved.tool.feed, 320)
  assert.equal(saved.tool.plunge, 80)
  assert.deepEqual(plan.heights, baseline.heights)
  assert.deepEqual(
    plan.path.moves,
    baseline.path.moves.map((m) =>
      m.op === 0 && m.kind === 'cut'
        ? { ...m, feed: 210 }
        : m.op === 1 && m.kind === 'plunge'
          ? { ...m, feed: 45 }
          : m,
    ),
  )
  assert.ok(plan.feed_minutes > baseline.feed_minutes)
  job.material = '1018'
  assert.throws(() => engine.planCam(job), /material/)
})
test('reject ambiguous or missing cut data before emitting moves', () => {
  const job = engine.readCamJob(plate)
  for (const cutting of [
    {},
    { feed: -1 },
    { feed: 4, plunge: -2 },
    { feed: 100001 },
    { units: 'inches', feed: 2 },
    { material: '1018', feed: 80 },
  ]) {
    const raw = JSON.stringify({ ...job, operations: [{ ...job.operations[0], cutting }] })
    assert.throws(() => engine.planCam(raw))
    assert.throws(() => engine.readCamJob(raw))
  }
  const raw = JSON.stringify(job).replace('"kind":"pocket"', '"kind":"pocket","cutting":{"feed":2,"feed":5}')
  assert.throws(() => engine.planCam(raw))
})
