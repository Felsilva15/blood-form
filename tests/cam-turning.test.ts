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

const insertSetup = () =>
  JSON.parse(readFileSync(new URL('../examples/cam/turning-inserts.json', import.meta.url), 'utf8'))

test('bar advance rejects an intermediate loss of grip even with full contact at both endpoints', () => {
  const job = insertSetup()
  job.operations = [job.operations[0]]
  job.bands = [
    { z: 0, length: 35, outer: 16, inner: 0 },
    { z: -35, length: 1, outer: 15, inner: 0 },
    { z: -36, length: 24, outer: 16, inner: 0 },
  ]
  for (const front of [-24, -40]) {
    assert.ok(engine.planCam({ ...job, chuck: { ...job.chuck, front, advance: 0 } }).remaining > 0)
  }
  assert.throws(() => engine.planCam(job), /grip.*during.*advance/i)
  job.bands[1].outer = 16
  job.bands[1].inner = 2
  const report = engine.planCam(job)
  assert.deepEqual(report.turning_grip, {
    start_front: -24,
    front: -40,
    back: -48,
    bar_tail: -60,
    checked_cuts: 2,
  })
  assert.deepEqual(engine.replayCam(job, report.path).turning_grip, report.turning_grip)
  job.bands[1].outer = 15
  job.flip = true
  assert.throws(() => engine.planCam(job), /grip/)
})

test('rounded bore retains the internal fillet and a wide rounded groove overlaps its flat floor', () => {
  const job = insertSetup()
  const plan = engine.planCam(job)
  const groove = plan.path.moves.filter((m) => m.op === 2 && m.kind === 'plunge' && m.x === 12)
  assert.equal(groove.length, 3)
  assert.equal(groove[0].z, -27)
  assert.equal(groove.at(-1)!.z, -28.5)
  for (let i = 1; i < groove.length; i++) assert.ok(groove[i - 1].z - groove[i].z <= 1.2 + 1e-10)
  assert.ok(plan.path.moves.filter((m) => m.op === 1).every((m) => m.x >= 2))
  const floor = plan.bands.find((b) => b.outer === 12)!
  assert.ok(Math.abs(floor.z + 27.4) < 1e-10 && Math.abs(floor.length - 2.7) < 1e-10)
  assert.equal(plan.bands[0].inner, 5)
  assert.equal(plan.bands[0].length, 11.5)
  const arc = (distance: number, r: number) => r - Math.sqrt(r * r - distance * distance)
  let remaining = 0
  for (const row of plan.bands) {
    const d = -row.z + row.length / 2
    const inner = d <= 11.5 ? 5 : d < 12 ? 5 - arc(d - 11.5, 0.5) : d < 22 ? 3 : 0
    const outer = d <= 27 || d >= 30.5 ? 16 : 12 + arc(Math.max(27.4 - d, d - 30.1, 0), 0.4)
    assert.ok(row.inner <= inner + 1e-9 && inner - row.inner <= plan.turning_bound + 1e-9)
    assert.ok(row.outer >= outer - 1e-9 && row.outer - outer <= plan.turning_bound + 1e-9)
    remaining += Math.PI * row.length * (row.outer ** 2 - row.inner ** 2)
  }
  assert.ok(Math.abs(remaining + plan.removed - Math.PI * 16 ** 2 * 60) < 1e-7)
  // Integrate (a ± sqrt(r² - z²))² from z=0 to r. The bore and each groove
  // corner use opposite signs. The pilot is uninterrupted behind the bore.
  const corner = (a: number, r: number, sign: number) =>
    a * a * r + (sign * a * Math.PI * r * r) / 2 + (2 * r ** 3) / 3
  const opening = 3 ** 2 * 10 + 5 ** 2 * 11.5 + corner(4.5, 0.5, 1)
  const relief = 16 ** 2 * 3.5 - 12 ** 2 * 2.7 - 2 * corner(12.4, 0.4, -1)
  const ideal = Math.PI * (opening + relief)
  assert.ok(plan.removed_min < ideal && ideal <= plan.removed_max)
  assert.equal(plan.turning_grip?.checked_cuts, plan.turning_changes.length - 1)
  assert.deepEqual(engine.replayCam(job, plan.path).bands, plan.bands)
  const noAdvance = structuredClone(job)
  noAdvance.chuck.advance = 0
  assert.throws(() => engine.planCam(noAdvance), /jaw/)
})

test('rounded turning rejects unreachable pilots, obstructed entries and unsupported groove floors', () => {
  const job = insertSetup()
  job.tools[1].nose_radius = 1
  assert.throws(() => engine.planCam(job), /flat.*groove/i)
  job.tools[1].nose_radius = 0.4
  job.tools[0].flute = 11
  assert.throws(() => engine.planCam(job), /reach/)
  job.tools[0].flute = 18
  job.operations[1].z = -1
  assert.throws(() => engine.planCam(job), /shoulder/i)
  job.operations[1].z = 0
  job.operations[0].length = 11
  assert.throws(() => engine.planCam(job), /pilot/i)
  job.operations[0].length = 22
  job.tools[0].stickout = 10
  assert.throws(() => engine.planCam(job), /holder.*stock/i)
})

test('a round blade reaching the pilot cannot leave a fictitious connection between samples', () => {
  const job = insertSetup()
  job.bands = [{ z: 0, length: 60, outer: 16, inner: 10 }]
  job.tools[1].nose_radius = 1
  const groove = { ...job.operations[2], x: 10, length: 2 }
  job.operations = [groove]
  assert.throws(() => engine.planCam(job), /connected|wall/)
  groove.x = 10.5
  const clear = engine.planCam(job)
  assert.ok(clear.bands.every((row) => row.outer - row.inner >= 0.5))
})

test('replay reports the cutting move which removes material from the active grip', () => {
  const job = insertSetup()
  job.chuck.advance = 0
  job.operations = [{ kind: 'turn', x: 14, length: 26, step_down: 2 }]
  job.tool = { diameter: 2, feed: 120, plunge: 40, flute: 30 }
  assert.throws(() => engine.planCam(job), /move 2: .*grip/i)
})

test('the 0.001 mm minimum flat survives subtraction of the two corner radii', () => {
  const job = insertSetup()
  job.tools[1].nose_radius = 0.9995
  job.operations[2].length = 2.002
  const path = engine.planCam(job).path
  assert.equal(path.moves.filter((m) => m.op === 2 && m.kind === 'plunge').length, 6)
  job.tools[1].nose_radius = 0.99951
  assert.throws(() => engine.planCam(job), /flat.*groove/i)
})
