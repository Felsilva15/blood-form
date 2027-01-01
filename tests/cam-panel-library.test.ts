import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(readFileSync('src/bloodform.wasm'))
const raw = readFileSync('examples/cam/panel-library.json', 'utf8')
const sample = () => JSON.parse(raw)
const plan = (job: object) => engine.nestCam(JSON.stringify(job))

test('named sheet tools resolve deterministically to portable scalar jobs with the same motion and stock', () => {
  const input = sample()
  for (const tool of input.tools) {
    const job = { ...input, process: tool.process, tool: tool.name }
    const a = plan(job)
    const snap = a.snapshot!
    assert.equal(snap.units, 'mm')
    assert.deepEqual(snap.tool, tool)
    assert.equal(plan(job).snapshot?.revision, snap.revision)
    const fixed = JSON.parse(snap.job)
    assert.ok(!('tools' in fixed || 'tool' in fixed))
    assert.equal(fixed.feed, tool.feed)
    assert.equal(fixed.head, tool.head)
    if (tool.process === 'router') assert.ok(!('kerf' in fixed))
    else assert.ok(!('cutter' in fixed || 'flute' in fixed || 'step_down' in fixed))
    assert.deepEqual(fixed.fixtures, job.fixtures)
    const b = plan(fixed)
    assert.deepEqual(b.moves, a.moves)
    assert.deepEqual(b.stock, a.stock)
    assert.equal(a.feed_minutes, a.cut_mm / tool.feed)
    const cuts = a.moves.filter((m) => m.kind === 'pierce' || m.kind === 'plunge')
    const layers = tool.process === 'router' ? Math.ceil(6 / tool.step_down) : 1
    assert.equal(cuts.length, 10 * layers)
    for (const [i, m] of cuts.entries()) {
      assert.equal(m.kind, tool.process === 'router' ? 'plunge' : 'pierce')
      if (i < 2 * layers) {
        const center = m.copy === 1 ? 18 : 68
        const r = tool.process === 'router' ? 0 : (10 - tool.kerf) / 2
        assert.ok(Math.abs(Math.hypot(m.x - center, m.y - 18) - r) < 1e-8)
      } else assert.ok(m.y !== 18 || ![18, 68].includes(m.x))
    }
    assert.equal(a.moves.filter((m) => m.kind === 'tab').length, 8 * layers)
    for (const r of a.remnants)
      assert.ok(r.x + r.width <= 104 || r.x >= 108 || r.y + r.length <= 50 || r.y >= 54)
  }
  const a = plan(input)
  input.tools[0].feed += 100
  const b = plan(input)
  assert.notEqual(a.snapshot!.revision, b.snapshot!.revision)
  assert.equal(plan(JSON.parse(a.snapshot!.job)).feed_minutes, a.feed_minutes)
  input.parts[0].quantity = 1
  assert.notEqual(plan(input).snapshot!.revision, b.snapshot!.revision)
})

test('library rejects ambiguous names, IDs, mixed units, competing inline parameters and unsupported heads', () => {
  for (const change of [
    { units: 'inch' },
    { units: undefined },
    { tool: 'Unknown' },
    { tool: 'Finish 3 ' },
    { tool: 'Fine laser' },
    { tool: undefined },
    { tools: [] },
    { tools: undefined },
    { cutter: 0 },
    { kerf: 0 },
    { head: 4 },
    { feed: 300 },
    { head_angle: 0 },
    { motion: 'tilted' },
  ])
    assert.throws(() => plan({ ...sample(), ...change }))
  for (const change of [
    { name: 'Straight 4' },
    { id: 1 },
    { id: 0 },
    { name: '' },
    { name: ' Slot' },
    { name: 'Slot\nRouter' },
    { units: 'inch' },
    { kerf: 0 },
    { head: 1 },
    { feed: 0 },
    { step_down: 19 },
    { cutter: 0 },
    { flute: null },
    { process: 'knife' },
    { tilt: 1 },
  ]) {
    const job = sample()
    Object.assign(job.tools[1], change)
    assert.throws(() => plan(job))
  }
  const beam = sample()
  beam.tools[2].cutter = 0
  assert.throws(() => plan(beam))
  assert.throws(() => engine.nestCam(raw.replace('"name":', '"name":"other","name":')))
})

test('head sweep blocks fixture tangency, rapid crossings and invalid sheet references after tool resolution', () => {
  const job = sample()
  const fixture = { id: 5, sheet: 1, x: 50, y: 17, width: 1, length: 2 }
  const check = (edits: object) => plan({ ...job, fixtures: [{ ...fixture, ...edits }] })
  assert.throws(() => check({}), /fixture 5.*move|move.*fixture 5/i)
  assert.throws(() => check({ x: 0, y: 10, width: 2 }), /fixture/i)
  assert.ok(check({ x: 0, y: 10, width: 1.99 }).placements.length)
  assert.throws(() => check({ x: 20, y: 24 }), /fixture/i)
  for (const bad of [{ x: -1 }, { width: 0 }, { sheet: 8 }, { height: 2 }, { id: 0 }, { x: 119.1 }])
    assert.throws(() => check(bad))
  assert.throws(() => plan({ ...job, fixtures: [fixture, fixture] }), /duplicate/i)
  job.process = 'laser'
  job.tool = 'Fine laser'
  assert.throws(() => check({ x: 0, y: 10, width: 3.75 }), /fixture/i)
  assert.ok(check({ x: 0, y: 10, width: 3.74 }).moves.length)
})

test('library use retains thickness, vacuum, hole and compensated clearance constraints', () => {
  const job = sample()
  job.zones = [{ sheet: 1, x: 6, y: 6, width: 90, length: 30 }]
  assert.equal(plan(job).placements.length, 2)
  job.zones[0].width = 89
  assert.throws(() => plan(job), /fit/)
  job.zones[0].width = 90
  assert.throws(() => plan({ ...job, process: 'plasma', tool: 'Plasma 1' }), /vacuum/)
  job.tools[0].flute = 5
  assert.throws(() => plan(job), /flute/)
  job.tools[0].flute = 12
  job.tools[0].head = 7
  assert.throws(() => plan(job), /spacing/)
  job.tools[0].head = 4
  job.parts[0].holes[0].diameter = 4
  assert.throws(() => plan(job), /hole/i)
})
