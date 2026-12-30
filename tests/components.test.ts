import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const root = [feature({ shape: 1, width: 10, depth: 10 })]
const pin = { name: 'Pin', material: 'Steel' as const, features: [feature({ shape: 1, width: 8, depth: 4 })] }
const poses = [origin, { ...origin, component: 1, x: 40 }]
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('distinct component histories contribute their own surfaces and volume moments', () => {
  const part = engine.build(root, poses, [pin])!
  near(part.analytic!.volume, 314 * Math.PI)
  near(part.analytic!.area, (150 + 64) * Math.PI)
  near(part.analytic!.centroid[0], (40 * 64) / 314)
  near(part.analytic!.centroid[2], (250 * 5 + 64 * 2) / 314)
  near(part.box.max[0], 44)
  const grams = ((250 * 2.7 + 64 * 7.85) * Math.PI) / 1000
  near(part.weighed!.mass, grams)
  near(part.weighed!.center[0], (40 * 64 * 7.85 * Math.PI) / 1000 / grams)
  assert.deepEqual([...new Set(part.mesh.source)], [0, 1])
  const spread = engine.exploded(root, poses, 1, 12, [pin])!
  near(spread.box.max[0], 50)
  near(spread.analytic!.volume, part.analytic!.volume)
})

test('empty root, shared sources and suppressed datums retain occurrence identity', () => {
  const instances = [
    { ...origin, x: 10, suppressed: true, angle: 90 },
    { ...origin, component: 1, x: 40, parent: 1 },
    { ...origin, component: 1 },
  ]
  const part = engine.build([], instances, [pin])!
  near(part.analytic!.volume, 128 * Math.PI)
  near(part.analytic!.centroid[0], 5)
  near(part.analytic!.centroid[1], 20)
  assert.deepEqual([...new Set(part.mesh.source)], [1, 2])
  assert.equal(
    engine.build(
      [],
      instances.map((p) => ({ ...p, suppressed: true })),
      [pin],
    ),
    null,
  )
})

test('reject stale or missing sources even on suppressed occurrences and fail on active empty solids', () => {
  assert.throws(() => engine.build(root, poses))
  assert.throws(() => engine.build(root, [{ ...origin, component: 2, suppressed: true }], [pin]))
  assert.throws(() => engine.build([], poses, [pin]))
  assert.throws(() => engine.build(root, poses, [{ ...pin, features: [] }]))
  assert.throws(() => engine.build(root, poses, [{ ...pin, features: [feature({ hidden: true })] }]))
  assert.throws(() => engine.build(root, poses, Array(33).fill(pin)))
})
