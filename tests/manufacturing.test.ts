import { feature, readProject } from '../src/project.ts'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const e = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const example = async (name: string) =>
  JSON.parse(await readFile(new URL('../examples/cam/' + name + '.json', import.meta.url), 'utf8'))
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('mill stock includes the union of a rounded pocket and four pecked holes', async () => {
  const job = await example('plate')
  const report = e.planCam(job)
  const volume = (30 * 20 - (4 - Math.PI) * 4) * 5 + 4 * Math.PI * 4 * 10
  assert.ok(report.removed_min <= volume && volume <= report.removed_max)
  assert.ok(Math.abs(report.removed - volume) < 0.01 * volume)
  close(report.removed + report.remaining, 60 * 40 * 10)
  assert.deepEqual([report.columns, report.rows, report.heights.length], [240, 160, 38400])
  assert.equal(report.heights[24 * 240 + 24], -10)
  assert.equal(report.heights[80 * 240 + 120], -5)
  assert.equal(report.heights[80 * 240 + 20], 0)
  assert.ok(report.cut_mm > 0 && report.feed_minutes > 0)
  assert.deepEqual(e.planCam(JSON.stringify(job)), report)
  const lines = report.preview.trim().split('\n')
  assert.ok(lines.every((line) => /^\(.*\)$/.test(line)))
  assert.equal(lines.length, report.path.moves.length + 2)
  assert.equal(report.path.moves.at(-1)?.z, job.clearance)
  assert.equal(report.path.moves.filter((m) => m.op === 1 && m.kind === 'plunge').length, 12)
  job.fixtures[0].x = 30
  assert.throws(() => e.planCam(job), /fixture/)
})

test('lathe stock conserves annular volume across OD, groove, peck drilling, boring and reversal', async () => {
  const job = await example('shaft')
  const report = e.planCam(job)
  const expected = Math.PI * ((16 ** 2 - 12 ** 2) * 30 + (12 ** 2 - 10 ** 2) * 6 + 4 ** 2 * 16 + 2 ** 2 * 8)
  close(report.removed, expected)
  close(report.remaining + expected, Math.PI * 16 ** 2 * 60)
  assert.equal(report.removed_min, report.removed_max)
  assert.ok(report.preview.includes('(START X40 Z4)'))
  assert.ok(report.path.moves.every((m) => m.x >= 0 && m.y === 0))
  const back = e.planCam({
    ...job,
    bands: report.bands,
    flip: true,
    operations: [{ kind: 'turn', x: 14, length: 5, step_down: 1 }],
  })
  close(back.removed, Math.PI * (16 ** 2 - 14 ** 2) * 5)
  close(back.remaining + back.removed, report.remaining)
  assert.equal(back.bands[0].outer, 14)
  assert.equal(back.bands.at(-1)?.inner, 4)
  assert.throws(() => e.planCam({ ...job, bands: [...report.bands, report.bands[0]] }))
})

test('relief keeps a raised island while machining the lower surrounding cells', async () => {
  const job = await example('relief')
  const report = e.planCam(job)
  const z = (x: number, y: number) =>
    report.heights[
      Math.floor((y / 24) * report.rows) * report.columns + Math.floor((x / 32) * report.columns)
    ]
  close(z(12, 12), 0)
  close(z(20, 12), -1)
  close(z(28, 4), -4)
})

test('invalid geometry, extra fields, non-finite values and unsupported operations give no partial plan', async () => {
  const job = await example('plate')
  for (const changes of [
    { machine: 'five-axis' },
    { stock: { ...job.stock, width: 0 } },
    { operations: [] },
    { tool: { ...job.tool, feed: Infinity } },
    { clearance: NaN },
    { resolution: 0.00001 },
    { operations: [...job.operations, { kind: 'swarf', step_down: 1, depth: 1 }] },
    { operations: [{ ...job.operations[0], width: 4 }] },
    { operations: [{ ...job.operations[0], stepOver: 2 }] },
    { operations: [{ ...job.operations[0], step_down: 0.0001 }] },
    { operations: [{ kind: 'drill', depth: 8, step_down: 1, x: 0, y: 10 }] },
    {
      operations: [
        {
          kind: 'slot',
          depth: 2,
          step_down: 1,
          points: [
            { x: 8, y: 8 },
            { x: 8, y: 8 },
          ],
        },
      ],
    },
    { fixtures: [{ ...job.fixtures[0], height: 0 }] },
  ])
    assert.throws(() => e.planCam({ ...job, ...changes }))
  assert.throws(() => e.planCam('{"machine":"mill","machine":"lathe"}'))
  assert.throws(() => e.planCam('[]'))
})

test('CAM derives a conservative target from CAD history before planning relief', async () => {
  const job = await example('relief')
  const features = [
    feature({ width: 32, length: 24, depth: 4 }),
    feature({ width: 8, length: 8, depth: 3, z: 4 }),
  ]
  const target = e.camTarget(features, job.stock, 32, 24)
  close(target.heights[12 * 32 + 16], -1)
  close(target.heights[0], -4)
  const plan = e.planCam({ ...job, operations: [{ ...job.operations[0], ...target }] })
  assert.ok(plan.removed > 0)
  assert.ok(
    plan.heights.every((z, i) => {
      const x = (((i % plan.columns) + 0.5) * 32) / plan.columns
      const y = ((Math.floor(i / plan.columns) + 0.5) * 24) / plan.rows
      return z >= (x > 12 && x < 20 && y > 8 && y < 16 ? -1 : -4)
    }),
  )
  assert.throws(() => e.camTarget(features, { ...job.stock, depth: 6 }, 32, 24))
  assert.throws(() => e.camTarget(features, job.stock, 0, 24))
  assert.throws(() => e.camTarget([], job.stock, 32, 24))
})

test('sheet cutting compensates inner and outer walls and refuses overlapping kerfs', async () => {
  const job = await example('sheet')
  const plan = e.planCam(job)
  for (const [op, near, far] of [
    [0, 12.5, 27.5],
    [1, 3.5, 36.5],
  ]) {
    const cuts = plan.path.moves.filter((m) => m.op === op && m.kind === 'cut')
    close(Math.min(...cuts.map((m) => m.x)), near)
    close(Math.max(...cuts.map((m) => m.x)), far)
    assert.ok(cuts.every((m) => m.z === -2))
  }
  assert.throws(() => e.planCam({ ...job, operations: [job.operations[0], job.operations[0]] }))
  assert.throws(() => e.planCam({ ...job, operations: job.operations.toReversed() }))
  assert.throws(() => e.planCam({ ...job, tool: { ...job.tool, flute: 100 } }))
  assert.ok(e.planCam({ ...job, machine: 'plasma' }).removed > 0)
})

test('a saved part can supply the target for a relief job, with no competing grid', async () => {
  const job = await example('model')
  const { features } = readProject(
    await readFile(new URL('../examples/cam/raised-land.bloodform', import.meta.url), 'utf8'),
  )
  const grid = e.camTarget(features, job.stock, 32, 24)
  const fromGrid = e.planCam({ ...job, operations: [{ ...job.operations[0], ...grid }] })
  assert.deepEqual(e.planCam(JSON.stringify(job), features), fromGrid)
  assert.throws(() => e.planCam({ ...job, operations: [{ ...job.operations[0], ...grid }] }, features))
  assert.throws(() => e.planCam(job, []))
  const plate = await example('plate')
  assert.throws(() => e.planCam(plate, features))
})

test('the mill travel envelope includes facing overrun and the first clearance move', async () => {
  const job = await example('plate')
  const travel = { x: -2, y: 0, z: -10, width: 64, length: 40, height: 16 }
  const request = {
    ...job,
    travel,
    fixtures: [],
    operations: [{ kind: 'face', depth: 0.35, step_down: 0.1, step_over: 4 }],
  }
  const plan = e.planCam(request)
  close(plan.removed, 60 * 40 * 0.35)
  assert.ok(plan.heights.every((z) => z === -0.35))
  assert.throws(() => e.planCam({ ...request, travel: { ...travel, width: 63.9 } }), /travel/)
  assert.throws(() => e.planCam({ ...request, travel: { ...travel, height: 15 } }), /travel/)
})

test('toolpath replay of stock samples matches an independent point-to-move oracle', async () => {
  const job = await example('plate')
  const points = [
    { x: 24, y: 10 },
    { x: 41, y: 18 },
    { x: 36, y: 32 },
    { x: 16, y: 27 },
  ]
  const plan = e.planCam({
    ...job,
    resolution: 1,
    operations: [
      {
        kind: 'slot',
        points: [
          { x: 3, y: 2 },
          { x: 42, y: 30 },
        ],
        depth: 1,
        step_down: 1,
      },
      { kind: 'profile', points, depth: 3, step_down: 2 },
      { kind: 'pocket', points, depth: 2, step_down: 1, step_over: 3 },
      { kind: 'bore', width: 12, x: 16, y: 18, depth: 4, step_down: 2, step_over: 2 },
      { kind: 'trace', points, depth: 0.5, step_down: 0.5 },
    ],
  })
  const p = plan.path.moves
  assert.ok(p.length > 200)
  for (let y = 0; y < plan.rows; y++) {
    for (let x = 0; x < plan.columns; x++) {
      let z = 0
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          b = p[i]
        if (b.kind === 'rapid') {
          assert.equal(b.z, job.clearance)
          continue
        }
        const dx = b.x - a.x,
          dy = b.y - a.y,
          u = x + 0.5 - a.x,
          v = y + 0.5 - a.y
        const distance =
          u * dx + v * dy <= 0
            ? Math.hypot(u, v)
            : u * dx + v * dy >= dx * dx + dy * dy
              ? Math.hypot(u - dx, v - dy)
              : Math.abs(u * dy - v * dx) / Math.hypot(dx, dy)
        if (distance <= job.tool.diameter / 2) z = Math.min(z, b.z)
      }
      close(plan.heights[y * plan.columns + x], z)
    }
  }
})

test('analytic volume checks over a range of repeated slot cuts and cylindrical shoulders', async () => {
  const mill = await example('plate')
  const turn = await example('shaft')
  for (let n = 0; n < 80; n++) {
    const diameter = 1 + (n % 16) / 10
    const tool = { ...mill.tool, diameter }
    const a = { x: 5.22 + n * 0.018, y: 7.741 - n * 0.002 }
    const b = { x: 44.123 + n * 0.03, y: 29.8 + n * 0.019 }
    const depth = 1.25 + (n % 11) * 0.2
    const slot = { kind: 'slot', points: [a, b], depth, step_down: 1 }
    const sim = e.planCam({
      ...mill,
      resolution: 0.4 + (n % 8) * 0.225,
      fixtures: [],
      tool,
      operations: [slot, slot],
    })
    const expected = depth * (diameter * Math.hypot(a.x - b.x, a.y - b.y) + (Math.PI * diameter ** 2) / 4)
    assert.ok(sim.removed_min <= expected && expected <= sim.removed_max)
    const x = 6.125 + n / 10
    const length = 8 + n / 7
    const r = e.planCam({ ...turn, operations: [{ kind: 'turn', x, length, step_down: 0.325 }] })
    close(r.removed, Math.PI * (turn.stock.radius ** 2 - x * x) * length)
    close(r.remaining + r.removed, Math.PI * turn.stock.radius ** 2 * turn.stock.depth)
  }
})
