import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
const engine = await startEngine(await readFile('src/bloodform.wasm'))
const sample = JSON.parse(await readFile('examples/cam/indexed.json', 'utf8'))

test('perpendicular and oblique bores share centered stock', () => {
  const run = (value: unknown) => engine.workcellCam(JSON.stringify(value))
  const report = run(sample)
  const exact = 40 * Math.PI * 2.5 ** 2 - (16 * 2.5 ** 3) / 3
  assert.ok(report.lower <= exact && report.upper >= exact)
  assert.equal(report.cuts[0] + report.cuts[1], report.removed)
  assert.equal(report.moves.length, 14)
  const tilt = { x: 0, y: 0, z: 10, b: 30, c: 20, depth: 8 }
  const angle = run({ ...sample, cuts: [tilt] })
  const expected = Math.PI * 2.5 ** 2 * 8
  assert.ok(angle.lower <= expected && angle.upper >= expected)
  assert.throws(() => run({ ...sample, cuts: [tilt, tilt] }), /misses/)
  assert.throws(() => run({ ...sample, clamp: 1 }))
  assert.throws(() => run({ ...sample, cuts: [{ ...tilt, b: 95 }] }), /limit/)
  assert.throws(() => run({ ...sample, reach: 20 }), /Holder/)
})

const slot = JSON.parse(await readFile('examples/cam/indexed-slot.json', 'utf8'))
const indexed = (value: unknown) => engine.workcellCam(JSON.stringify(value))

test('the exported indexed stock mask agrees with every voxel of a tilted slot and an intersecting side bore', () => {
  const report = indexed(slot)
  assert.deepEqual([report.nx, report.ny, report.nz], [80, 80, 80])
  assert.equal(report.removed_hex.length, 128000)
  assert.equal(report.feed_mm, 12)
  const counts = [0, 0, 0, 0]
  for (let k = 0; k < 80; k++)
    for (let j = 0; j < 80; j++)
      for (let i = 0; i < 80; i++) {
        const x = (i + 0.5) / 4 - 10,
          y = (j + 0.5) / 4 - 10,
          z = (k + 0.5) / 4 - 10
        // Rotate the point about the top entrance into local coordinates.
        // The two legs of the slot run along local +Y then local +X.
        const u = (Math.sqrt(3) * x) / 2 - (z - 10) / 2,
          v = y + 4,
          depth = -x / 2 - (Math.sqrt(3) * (z - 10)) / 2
        const dy = Math.max(0, -v, v - 8),
          dx = Math.max(0, -u, u - 4)
        let tool = -1
        if (depth <= 8 && u * u + v * v <= 4) tool = 0
        else if (depth <= 8 && u * u + dy * dy <= 4) tool = 1
        else if (depth <= 8 && (v - 8) ** 2 + dx * dx <= 4) tool = 2
        else if (y * y + z * z <= 4) tool = 3
        const n = (k * 80 + j) * 80 + i
        const removed = (Number.parseInt(report.removed_hex[Math.floor(n / 4)], 16) >> (n % 4)) & 1
        assert.equal(removed, Number(tool >= 0))
        if (tool >= 0) counts[tool]++
      }
  assert.ok(counts.every((x) => x > 0))
  const volumes = counts.map((n) => n / 64)
  assert.deepEqual(
    report.moves.filter((m) => ['plunge', 'feed'].includes(m.kind)).map((m) => m.removed),
    volumes,
  )
  assert.equal(
    report.removed,
    volumes.reduce((a, b) => a + b),
  )
  assert.deepEqual(report.cuts, [volumes[0] + volumes[1] + volumes[2], volumes[3]])
  assert.equal(report.remaining + report.removed, 8000)
  assert.ok(report.lower <= report.removed && report.upper >= report.removed)
  for (const [i, m] of report.moves.entries()) {
    const lock = slot.cuts[m.cut]
    assert.equal(m.b, lock.b)
    assert.equal(m.c, lock.c)
    if (m.kind === 'index') {
      assert.deepEqual(m.pivot, { x: 0, y: 0, z: 200 })
      if (i > 0) assert.deepEqual(report.moves[i - 1].pivot, m.pivot)
    }
    const d = { x: Math.sin((m.b * Math.PI) / 180), y: 0, z: Math.cos((m.b * Math.PI) / 180) }
    const gauge = slot.reach + slot.length
    for (const axis of ['x', 'y', 'z'] as const)
      assert.ok(Math.abs(m.pivot[axis] - m.tip[axis] - gauge * d[axis]) < 1e-8)
  }
})

test('a tilted slot contains the analytic capsule volume and local coordinates follow signed tilt and spin', () => {
  const single = { ...slot.cuts[0], points: [{ x: 0, y: 8 }] }
  const r = indexed({ ...slot, cuts: [single] })
  const exact = 8 * (Math.PI * 2 ** 2 + 8 * 4)
  assert.ok(r.lower < exact && exact < r.upper && Math.abs(r.removed - exact) < 8)
  const side = { x: 0, y: 10, z: 0, b: 90, c: 90, depth: 4, points: [{ x: 2, y: 3 }] }
  const pose = indexed({ ...slot, cuts: [side] }).moves[4]
  assert.equal(pose.kind, 'feed')
  assert.ok(
    Math.abs(pose.tip.x + 3) < 1e-8 && Math.abs(pose.tip.y - 6) < 1e-8 && Math.abs(pose.tip.z + 2) < 1e-8,
  )
  const negative = indexed({ ...slot, cuts: [{ ...side, b: -90, c: -90 }] }).moves[4]
  assert.ok(
    Math.abs(negative.tip.x - 3) < 1e-8 &&
      Math.abs(negative.tip.y - 6) < 1e-8 &&
      Math.abs(negative.tip.z - 2) < 1e-8,
  )
})

test('indexed motion blocks a clamp along the stroke, the translated retract, holder intrusion, unlocked points and excessive work', () => {
  const line = { ...slot.cuts[0], x: -4, b: 0, points: [{ x: 0, y: 8 }] }
  const blocked = (x: number, y: number, z: number) => () =>
    indexed({ ...slot, cuts: [line], fixtures: [{ x, y, z, width: 0.1, length: 0.1, height: 0.1 }] })
  assert.throws(blocked(-4, 0, 12), /Cutter on feed meets fixture/)
  assert.throws(blocked(-1.5, 0, 28), /Holder on feed meets fixture/)
  assert.throws(blocked(-4, 4, 82), /retract meets fixture/)
  assert.throws(
    () => indexed({ ...slot, reach: 12, cuts: [{ ...slot.cuts[0], points: [{ x: 6, y: 0 }] }] }),
    /Holder.*stock/,
  )
  for (const point of [
    { x: 0, y: 2, z: 1 },
    { x: 1, y: 2, c: 1 },
    { x: 0, y: 0 },
    { x: 20, y: 0 },
  ])
    assert.throws(() => indexed({ ...slot, cuts: [{ ...line, points: [point] }] }))
  assert.throws(
    () => indexed({ ...slot, cuts: [{ ...line, points: Array(256).fill({ x: 0, y: 1 }) }] }),
    /segment budget/,
  )
  assert.throws(() => indexed({ ...slot, pitch: 0.1 }), /grid/)
  const side = { x: 0, y: 10, z: 0, b: 90, c: 90, depth: 5 }
  assert.throws(() => indexed({ ...slot, cuts: [side, { ...side, y: -10, c: -91 }] }), /branch/)
})

test('nonuniform grid dimensions and an incomplete final mask nibble preserve stock counts', () => {
  const request = {
    ...slot,
    stock: { width: 9.1, length: 10.1, depth: 11.1 },
    pitch: 0.5,
    cuts: [
      {
        x: 0,
        y: 0,
        z: 5.55,
        b: 0,
        c: 0,
        depth: 5,
        points: [
          { x: 1, y: 0 },
          { x: 0, y: 0 },
        ],
      },
    ],
  }
  const r = indexed(request)
  const count = 19 * 21 * 23
  assert.deepEqual([r.nx, r.ny, r.nz], [19, 21, 23])
  assert.equal(r.removed_hex.length, Math.ceil(count / 4))
  assert.ok(Number.parseInt(r.removed_hex.at(-1)!, 16) < 2 ** (count % 4))
  const removed = [...r.removed_hex].reduce(
    (n, d) => n + Number.parseInt(d, 16).toString(2).split('1').length - 1,
    0,
  )
  const expected = 9.1 * 10.1 * 11.1
  assert.ok(Math.abs(r.removed - (expected * removed) / count) < 1e-7)
  assert.ok(Math.abs(r.remaining + r.removed - expected) < 1e-7)
  assert.equal(r.moves[5].removed, 0)
})
