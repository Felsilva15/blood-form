import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeInstance, type Instance } from '../src/project.ts'
const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const drive = (spin = 0, branch = 1): Instance[] => [
  { ...origin, fixed: true },
  { ...origin, z: 5, spin, mate: 1, parent: 1 },
  {
    ...origin,
    z: 5,
    mate: 12,
    parent: 2,
    crank_radius: 12,
    coupler_length: 41,
    slide_angle: 0,
    slide_offset: 9,
    branch,
  },
  { ...origin, mate: 13, parent: 3 },
]
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b)
test('slider-crank places the pin on both sides of the crank-tip projection', () => {
  for (const [branch, expected] of [
    [1, 52],
    [2, -28],
  ]) {
    const p = engine.placements(drive(0, branch))
    near(p[8], 12)
    near(p[9], 0)
    near(p[10], 10)
    near(p[12], expected)
    near(p[13], 9)
    near(p[14], 5)
    near(p[15], 0)
  }
})

test('coincident headings land on an exact inclusive stroke stop for every guide orientation', () => {
  for (const [r, l] of [
    [12, 41],
    [36, 12],
    [23, 12],
  ])
    for (const branch of [1, 2]) {
      const stop = r + (branch === 1 ? l : -l)
      for (let spin = -180; spin <= 180; ++spin) {
        const rows = drive(spin, branch)
        Object.assign(rows[2], { crank_radius: r, coupler_length: l, slide_angle: spin, slide_offset: 0 })
        Object.assign(rows[3], { travel_min: stop - 10, travel_max: stop })
        const p = engine.placements(rows)
        near(p[12], stop * Math.cos((spin * Math.PI) / 180))
        near(p[13], stop * Math.sin((spin * Math.PI) / 180))
      }
    }
})

const plate = feature({ width: 10, length: 6, depth: 2 })
const project = (instances: Instance[]) => ({
  ...empty(),
  features: [plate],
  instances,
  start_in_assembly: true,
})
const deg = Math.PI / 180

test('slider-crank branches solve both pin constraints and the oriented guide under rotation', () => {
  for (const side of [1, 2])
    for (const angle of [0, 37.5, -115])
      for (let spin = -180; spin <= 180; spin++) {
        const rows = drive(spin, side)
        const heading = 48,
          originX = 31,
          originY = -25
        Object.assign(rows[1], { x: originX, y: originY, angle: heading })
        Object.assign(rows[2], { slide_angle: angle, slide_offset: -7 })
        const p = engine.placements(rows)
        const ux = Math.cos((heading + angle) * deg),
          uy = Math.sin((heading + angle) * deg)
        near(p[8] - originX, 12 * Math.cos((heading + spin) * deg))
        near(p[9] - originY, 12 * Math.sin((heading + spin) * deg))
        near(p[12], p[8] + 41 * Math.cos(p[11] * deg))
        near(p[13], p[9] + 41 * Math.sin(p[11] * deg))
        near(-(p[12] - originX) * uy + (p[13] - originY) * ux, -7)
        near(Math.cos(p[15] * deg), ux)
        near(Math.sin(p[15] * deg), uy)
        assert.equal((p[12] - p[8]) * ux + (p[13] - p[9]) * uy > 0, side === 1)
      }
})
test('CSV reports signed guide travel. An unreachable sample or exceeded stop rejects the entire study', () => {
  const rows = drive()
  const sweep = () => engine.jointSweep(project(rows), 1, 0, 5)
  const samples = sweep()
    .csv.trim()
    .split('\r\n')
    .filter((line) => line.includes(',Placement,4,'))
    .map((line) => line.split(',').map(Number))
  assert.equal(samples.length, 5)
  near(samples[0][16], 28)
  near(samples[2][16], 52)
  near(samples[4][16], 28)
  rows[3].travel_min = 29
  assert.equal(engine.placements(rows).length, 16)
  assert.throws(sweep)
  rows[3].travel_min = -100
  rows[2].coupler_length = 18
  assert.equal(engine.placements(rows).length, 16)
  assert.throws(sweep)
})

test('gear drives and suppressed pivots propagate through the carriage to a rigid child', () => {
  const rows = drive()
  rows.splice(1, 0, { ...origin, parent: 1, mate: 1, spin: 45, suppressed: true })
  Object.assign(rows[2], { mate: 7, driver: 2, ratio: -2 })
  rows[3].parent = 3
  rows[4].parent = 4
  rows[4].suppressed = true
  rows.push({ ...origin, parent: 5, x: 6 })
  const solved = engine.placements(rows)
  const direct = engine.placements(drive(-90))
  near(solved[20], direct[12] + 6)
  near(solved[21], direct[13])
  const part = engine.build([plate], rows)!
  assert.equal(part.topology.shells, 4)
  const step = new TextDecoder().decode(engine.step(part))
  assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 4)
  const subassembly = {
    features: [plate],
    instances: rows,
    components: [],
    material: 'Steel' as const,
    name: 'Slider',
  }
  const nested = engine.build([], [{ ...origin, angle_x: 48, component: 1 }], [subassembly])!
  near(nested.volume, part.volume)
  const detached = structuredClone(rows)
  for (const index of [3, 4]) Object.assign(detached[index], engine.rebase(rows, index, 0))
  engine.placements(detached).forEach((x, i) => near(x, solved[i]))
})
test('saved v1 slider linkage retains optional guide defaults, limits, and configuration references', () => {
  const rows = drive(42, 2)
  delete rows[2].slide_angle
  delete rows[2].slide_offset
  rows[3].travel_min = -60
  rows[3].travel_max = 40
  const config = { name: 'Far', instances: drive(), materials: [], material: 'Brass' }
  const restored = readProject(JSON.stringify({ ...project(rows), assembly_configurations: [config] }))
  assert.deepEqual(restored.instances, rows)
  assert.deepEqual(restored.assembly_configurations, [config])
  near(engine.placements(restored.instances)[13], 0)
  for (const index of [0, 1, 2, 3]) assert.throws(() => removeInstance(restored, index))
  const free = readProject(
    JSON.stringify({ ...project(rows.map(() => origin)), assembly_configurations: [config] }),
  )
  assert.throws(() => removeInstance(free, 3))
  assert.equal(free.instances.length, 4)
})
test('a slider-crank cannot be singular, partial, mixed with another linkage or independently driven', () => {
  for (const update of [
    { slide_offset: 41 },
    { slide_offset: 42 },
    { slide_angle: 10001 },
    { crank_radius: 0 },
    { coupler_length: 0 },
    { rocker_length: 20 },
    { pivot_x: 9 },
    { branch: 3 },
    { spin: 7 },
    { parent: 1 },
    { mirror_axis: 2 },
  ]) {
    const rows = drive()
    Object.assign(rows[2], update)
    assert.throws(() => engine.placements(rows))
  }
  for (const update of [
    { travel: 3 },
    { travel_min: 60 },
    { travel_max: -1 },
    { slide_offset: 9 },
    { parent: 1 },
    { mate: 11 },
  ]) {
    const rows = drive()
    Object.assign(rows[3], update)
    assert.throws(() => engine.placements(rows))
  }
  for (const edit of [
    (rows: Instance[]) => rows.pop(),
    (rows: Instance[]) => (rows[0].slide_angle = 1),
    (rows: Instance[]) => (rows[2].pivot_y = 1),
    (rows: Instance[]) => (rows[3].mate = 11),
  ]) {
    const rows = drive()
    edit(rows)
    assert.throws(() => readProject(JSON.stringify(project(rows))))
    assert.throws(() => engine.placements(rows))
  }
})
