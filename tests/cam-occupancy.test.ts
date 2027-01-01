import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(await readFile('src/bloodform.wasm'))
const source = await readFile('examples/cam/channel-turrets.json', 'utf8')
const cell = () => JSON.parse(source)
const run = (q: unknown) => engine.camChannels(JSON.stringify(q))

test('simultaneous turns require shared coordinates even on different stations', () => {
  const q = cell()
  delete q.turrets
  assert.throws(() => run(q), /turret/i)
})

test('two parallel spindles have a known closest approach inside a feed move', () => {
  const report = engine.camChannels(source)
  assert.equal(report.qualified, false)
  assert.equal(report.parts, 1)
  assert.equal(report.runs.length, 2)
  const main = report.runs.find((s) => s.channel === 1)!
  const sub = report.runs.find((s) => s.channel === 2)!
  // Two advances of 10 and 20 minus a 20 mm cutoff and 1 mm kerf shift
  // the main free face to Z=9. The opposite spindle's face is Z=10.
  assert.deepEqual(
    main.steps.map((p) => p.at),
    [4, 7, 15, 18, 26, 34],
  )
  assert.deepEqual(
    main.steps.map((p) => p.z),
    [13, 13, -3, -3, 13, 13],
  )
  assert.deepEqual(
    sub.steps.map((p) => p.z),
    [6, 6, 22, 22, 6, 6],
  )
  assert.deepEqual(
    main.steps.map((p) => p.x),
    [14, 8, 8, 14, 14, 14],
  )
  assert.equal(report.clearances.length, 1)
  const check = report.clearances[0]
  // At t=7 the faces of the two moving tools are 7 mm apart in Z.
  // The turrets close at 4 mm/s. Y separation is 7 with two 3 mm radii.
  assert.deepEqual([check.first, check.second, check.start, check.end], [5, 6, 4, 34])
  assert.equal(check.pair, 'turret / turret')
  assert.ok(Math.abs(check.at - (7 + 7 / 4)) < 1e-8)
  assert.ok(Math.abs(check.gap - (7 - 2 * 3)) < 1e-8)
})

test('endpoint tests miss an interior collision and exact tangency', () => {
  for (const y of [5.9, 6]) {
    const q = cell()
    q.turrets[1].y = y
    assert.ok(Math.hypot(y, 7) > 6 && Math.hypot(y, 25) > 6)
    assert.throws(() => run(q), /5.*6.*turret.*turret.*8.75/)
  }
})

test('changing the start time clears the same paths when the events still overlap', () => {
  const q = cell()
  q.turrets[1].y = 5.9
  q.events[5].start = 20
  q.events[6].start = 50
  const r = run(q)
  assert.equal(r.clearances[0].start, 20)
  assert.equal(r.clearances[0].end, 34)
  assert.ok(r.clearances[0].gap > 0)
  q.events[5].station = 1
  assert.throws(() => run(q), /occupied station/)
})

test('missing holders, unsupported frames, invalid clocks and rapid overruns fail closed', () => {
  const q = cell()
  q.events[4].duration = 21
  assert.throws(() => run(q), /duration|rapid/)
  for (const turrets of [[cell().turrets[0]], [cell().turrets[0], cell().turrets[0]], []]) {
    assert.throws(() => run({ ...cell(), turrets }), /turret/i)
  }
  for (const change of [{ radius: 0 }, { rapid: 0 }, { x: 1e9 }, { channel: 3 }]) {
    const q = cell()
    Object.assign(q.turrets[1], change)
    assert.throws(() => run(q), /turret/i)
  }
  const p = cell()
  const job = JSON.parse(p.programs[1].job)
  delete job.tool.stickout
  delete job.tool.holder_diameter
  delete job.tool.holder_length
  p.programs[1].job = JSON.stringify(job)
  assert.throws(() => run(p), /holder/)
  assert.throws(
    () => engine.camChannels(source.replace('"rapid": 120', '"rapid": 120, "rapid": 80')),
    /duplicate/,
  )
  assert.throws(
    () => engine.camChannels(source.replace('"rapid": 120', '"rapid": 120, "path": []')),
    /unsupported/,
  )
})

test('holder pairs, mixed pairs and final-pose holds occupy distinct swept volumes', () => {
  const q = cell()
  q.turrets[1].y = 5.2
  q.turrets[0].radius = 1.1
  q.turrets[1].radius = 1.1
  // Two half-gauge balls have radius sqrt(2.5² + 1²). Bare turret
  // spheres would clear by 3 mm while the holder volumes intersect.
  assert.ok(2 * Math.hypot(2.5, 1) > 5.2)
  assert.throws(() => run(q), /tool and holder \/ tool and holder.*8.75/)
  const mixed = cell()
  Object.assign(mixed.turrets[1], { x: 2.5, y: 5.6 })
  assert.ok(Math.hypot(2.5, 5.6) > 6 && 5.6 < 3 + Math.hypot(2.5, 1))
  assert.throws(() => run(mixed), /turret \/ tool and holder.*8.75/)
  // Main has stopped at 26 s. Sub feeds through Z=13 after 3 s of
  // rapid approach then 7 mm at 2 mm/s, inside the final 8 s dwell.
  const delayed = cell()
  delayed.turrets[1].y = 1
  delayed.events[5].start = 26
  delayed.events[6].start = 56
  assert.throws(() => run(delayed), /tool and holder \/ turret.*32.5/)
})

test('a cross drill uses the radial live-tool frame independently of work indexing', async () => {
  const q = cell()
  const drill = JSON.parse(
    JSON.parse(await readFile('examples/cam/channel-cell.json', 'utf8')).programs[1].job,
  )
  drill.stock.width = 99
  q.programs[0].job = JSON.stringify(drill)
  Object.assign(q.events[4], { kind: 'cross', duration: 125, value: 90 })
  Object.assign(q.turrets[0], { rapid: 600, radius: 7 })
  q.turrets[1].y = 100
  const r = run(q)
  const main = r.runs.find((s) => s.channel === 1)!
  assert.ok(r.clearances[0].gap > 0)
  assert.equal(main.gauge, 35)
  assert.equal(r.holes[0].angle, 90)
  const path = engine.planCam(drill).path.moves
  // A local X of 9 counts from the shifted main face towards negative Z.
  // Rectangular stock top Z=0 corresponds to the +10 mm radial surface.
  for (const [i, m] of path.entries()) {
    const p = main.steps[i]
    assert.deepEqual([p.x, p.y, p.z], [10 + m.z, m.y - 10, 9 - m.x])
  }
  assert.ok(main.steps.some((m) => m.z === 0 && m.x === -10))
  q.events[4].value = 180
  const rotated = run(q)
  assert.equal(rotated.holes[0].angle, 180)
  assert.deepEqual(rotated.runs, r.runs)
})

test('reversed input order, numerical contact margin, unregistered origin and serial legacy study', async () => {
  const q = cell()
  q.turrets.reverse()
  q.events.reverse()
  assert.deepEqual(run(q).clearances, run(cell()).clearances)
  q.turrets[0].y = 6.0000009
  assert.throws(() => run(q), /interference/)
  q.turrets[0].y = 6.0000011
  assert.ok(run(q).clearances[0].gap > 1e-6)
  const job = JSON.parse(q.programs[0].job)
  job.origin = { x: 1, y: 0, z: 0 }
  q.programs[0].job = JSON.stringify(job)
  assert.throws(() => run(q), /origin/)
  const serial = engine.camChannels(await readFile('examples/cam/channel-cell.json', 'utf8'))
  assert.deepEqual(serial.clearances, [])
  assert.deepEqual(serial.runs, [])
  assert.ok(serial.warnings.some((w) => w.includes('No concurrent cutting envelopes')))
  assert.equal(serial.qualified, false)
})

function boundarySchedule(y: number) {
  const q = cell()
  Object.assign(q.turrets[1], { y, z: 17 })
  q.events[5].start = 34
  q.events[6].start = 64
  return q
}

test('opposing programs at a shared timestamp reject both penetration and exact tangency', () => {
  // Both programs are at X=14. CH1 ends at Z=9+4 and CH2 starts at Z=17-4.
  // Their only separation is Y. The two turret radii total 6 mm.
  for (const y of [0, 6]) {
    const q = boundarySchedule(y)
    assert.throws(() => run(q), /5 and 6: turret \/ turret interference at 34/)
    // Swap the earlier and later runs. Neither merge order can drop the instant.
    q.events[4].start = 34
    q.events[5].start = 4
    assert.throws(() => run(q), /5 and 6: turret \/ turret interference at 34/)
  }
})

test('logical station locks release at the boundary while registered geometry stays checked', () => {
  const q = boundarySchedule(7)
  q.events[5].station = 1
  const report = run(q)
  assert.deepEqual(report.clearances, [
    {
      first: 5,
      second: 6,
      start: 34,
      end: 34,
      at: 34,
      gap: 1,
      pair: 'turret / turret',
    },
  ])
  q.events[5].start = 33.999
  assert.throws(() => run(q), /occupied station/)
})

test('separated clocks do not compare positions reached at different times', () => {
  const q = boundarySchedule(0)
  q.events[5].start = 34.001
  q.events[6].start = 65
  const report = run(q)
  assert.deepEqual(report.clearances, [])
  assert.equal(report.runs[0].steps.at(-1)?.at, 34)
  assert.equal(report.runs[1].steps[0].at, 34.001)
  assert.equal(report.qualified, false)
})
