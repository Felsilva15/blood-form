import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'
import { startQueries } from '../src/queries.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const q = await startQueries(wasm)
const tube = feature({ shape: 8, width: 10, length: 4, depth: 12 })
const center = feature({ datum: 3, z: 6 })
const end = feature({ datum: 3, x: -8, z: 6 })
const mid = feature({ datum: 10, reference: 2, reference_b: 3 })
const rim = feature({ datum: 3, x: 3, y: 4, z: 6 })
const rows = [tube, center, end, mid, rim]

test('classify linked and ordinary points in pick order and recompute after changing a parent', () => {
  const original = structuredClone(rows)
  const hits = q.solidPoints(rows, [
    { x: -4, y: 0, z: 6 },
    { x: 0, y: 0, z: 6 },
    { x: 3, y: 4, z: 6 },
  ])
  const expected = hits.flatMap(({ signedDistance, classification, closest, analytic }) => [
    signedDistance,
    { inside: -1, boundary: 0, outside: 1 }[classification],
    closest.x,
    closest.y,
    closest.z,
    Number(analytic),
  ])
  assert.deepEqual(cad.classifyPoints(rows, [3, 1, 4]), expected)
  const moved = [tube, center, { ...end, x: -12 }, mid, rim]
  assert.deepEqual(cad.classifyPoints(moved, [3]), [1, 1, -5, 0, 6, 1])
  assert.deepEqual(rows, original)
})

test('classify a world-space front-plane datum against a faceted box', () => {
  const box = feature({ width: 12, length: 6, depth: 8 })
  const front = feature({ datum: 3, support: 1, x: 2, y: 5, z: 4 })
  assert.deepEqual(cad.classifyPoints([box, front], [1]), [1, 1, 2, -3, 5, 0])
})

test('reject empty geometry, duplicate, mixed and stale point selections', () => {
  for (const picks of [[], [1, 0], [2, 2], [1, 5], [-1], [1.1], [Infinity], [2 ** 32 + 1]]) {
    assert.throws(() => cad.classifyPoints(rows, picks), /point/i)
  }
  assert.throws(() => cad.classifyPoints([center], [0]), /point/i)
  const suppressed = [tube, center, { ...end, hidden: true }, mid, rim]
  assert.throws(() => cad.classifyPoints(suppressed, [1, 2]), /point/i)
  assert.throws(() => cad.classifyPoints(suppressed, [1, 3]), /point/i)
  assert.deepEqual(cad.classifyPoints(suppressed, [1]), [2, 1, 2, 0, 6, 1])
})
