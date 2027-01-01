import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type CamJob } from '../src/engine.ts'

const engine = await startEngine(await readFile('src/bloodform.wasm'))
const sample = await readFile('examples/cam/cylindrical-fixture.json', 'utf8')
const source = JSON.parse(sample)
const body = source.fixtures[0]
const at = (changes: object): CamJob => ({ ...source, fixtures: [{ ...body, ...changes }] })

test('a vertical locator clears a rounded capsular end where its enclosing box collides', () => {
  const job = engine.readCamJob(sample)
  const report = engine.planCam(job)
  assert.deepEqual(report.setup?.job.fixtures, [body])
  assert.ok(Math.abs(report.clearance_min - (Math.hypot(1.5, 1.5) - 2)) < 1e-10)
  assert.deepEqual(report.clearance_fixture, {
    number: 1,
    id: 42,
    role: 'locator',
    shape: 'cylinder',
    component: 'cutter or shank',
  })
  assert.ok(report.warnings.some((warning) => /near miss.*locator.*42/.test(warning)))
  assert.throws(() => engine.planCam(at({ shape: 'box' })), /cutter or shank.*fixture 1/)
  const ring = report.fixture_outlines![0]
  assert.equal(ring.number, 1)
  assert.equal(ring.points.length, 48)
  for (const p of ring.points) assert.ok(Math.abs(Math.hypot(p.x - 12.5, p.y - 8.5) - 1) < 1e-10)
  assert.deepEqual(engine.replayCam(job, report.path).heights, report.heights)
  const changed = structuredClone(job)
  changed.fixtures![0].role = 'support'
  assert.throws(() => engine.replayCam(changed, report.path, [], report.checkpoints[0]), /checkpoint/)
})

test('a small post touches the swept cutter between endpoints and misses by a known amount', () => {
  const midway = { x: 6.5, y: 8 }
  assert.throws(() => engine.planCam(at(midway)), /move .*cutter or shank.*fixture 1.*locator.*42/)
  assert.throws(() => engine.planCam(at({ ...midway, y: 8 + 5e-9 })), /fixture 1/)
  const report = engine.planCam(at({ ...midway, y: 8.25 }))
  assert.ok(Math.abs(report.clearance_min - 0.25) < 1e-10)
  const move = report.path.moves[report.clearance_move]
  assert.equal(move.kind, 'cut')
  assert.ok(Math.abs(move.x - 7.5) > 2)
})

test('finite holder and shank sweeps include axial caps, rapid traverses and holder-only contact', () => {
  const tall = { x: 6.5, y: 10, z: 4, height: 1 }
  assert.throws(() => engine.planCam(at(tall)), /move .*holder contact.*fixture 1.*locator.*42/)
  const near = engine.planCam(at({ ...tall, y: 10.5 }))
  assert.equal(near.clearance_fixture?.component, 'holder')
  assert.ok(Math.abs(near.clearance_min - 0.5) < 1e-10)
  const over = { x: 1, y: 2.5, z: 14, height: 0.1 }
  assert.throws(() => engine.planCam(at(over)), /move 1: holder contact/)
  const clear = engine.planCam(at({ ...over, z: 14.5 }))
  assert.equal(clear.clearance_min, 0.5)
  const unchecked = at({ ...over, z: 14.5 })
  unchecked.tool = { diameter: 2, flute: 6, feed: 300, plunge: 50 }
  assert.throws(() => engine.planCam(unchecked), /cutter or shank contact/)
})

test('fixture identity, role, shape and dimensions are validated before job import and planning', () => {
  const invalid: CamJob[] = [
    ...[
      { shape: 'cone' },
      { shape: null },
      { role: 'turret' },
      { role: null },
      { id: 0 },
      { id: 1000000000 },
      { length: 2.0001 },
      { width: 0, length: 0 },
      { height: 0 },
      { radius: 1 },
    ].map(at),
    { ...source, fixtures: [body, body] },
    {
      ...source,
      fixtures: [
        { ...body, id: 2 },
        { ...body, id: undefined },
      ],
    },
    ...[{ shape: 'box' }, { shape: 'cylinder' }, { id: 3 }, { role: 'support' }].map((meta) => ({
      ...source,
      travel: { x: -1, y: -1, z: -10, width: 25, length: 25, height: 30, ...meta },
    })),
  ]
  for (const job of invalid) {
    const raw = JSON.stringify(job)
    assert.throws(() => engine.readCamJob(raw), raw)
    assert.throws(() => engine.planCam(job), raw)
  }
  assert.throws(() => engine.readCamJob(sample.replace('"id": 42', '"id": 7, "id": 42')))
})
