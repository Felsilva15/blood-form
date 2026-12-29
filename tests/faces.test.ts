import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ width: 60, length: 30, depth: 20 })
const profile = feature({ sketch: true, reference: 1, face: 1, width: 12, length: 8 })
const cut = feature({ profile: 2, cut: true, depth: 5 })

test('picked face keys resolve to persistent local sketch frames on all six walls', () => {
  const p = engine.build([base])!
  const keys = new Set(p.mesh.faceKeys)
  assert.equal(keys.size, 6)
  assert.equal(p.mesh.faceKeys.length, p.mesh.triVerts.length / 3)
  for (const key of keys) {
    const plane = p.frames.get(key)!
    assert.equal(plane.face?.owner, 0)
    const sketch = { ...profile, face: plane.face!.code }
    const result = engine.build([base, sketch, cut])!
    assert.deepEqual(result.frames.get(1)?.normal, plane.normal)
    assert.deepEqual(result.frames.get(1)?.origin, plane.origin)
    assert(Math.abs(result.volume - (36000 - 12 * 8 * 5)) < 1e-6)
    assert.equal(result.inactive.size, 0)
    assert.ok(engine.step(result).length > 0)
  }
})

test('a pocket follows an edited top face and a new sketch follows the resulting floor', () => {
  const floor = feature({ ...profile, reference: 3, face: 1, width: 6, length: 4 })
  const fs = [base, profile, cut, floor, feature({ ...cut, profile: 4, depth: 3 })]
  const saved = readProject(JSON.stringify({ ...empty(), features: fs }))
  assert.deepEqual(saved.features, fs)
  for (const depth of [20, 28]) {
    const p = engine.build([{ ...base, depth }, ...saved.features.slice(1)])!
    assert.equal(p.frames.get(1)?.origin[2], depth)
    assert.equal(p.frames.get(3)?.origin[2], depth - 5)
    assert(Math.abs(p.volume - (60 * 30 * depth - 480 - 72)) < 1e-6)
    assert.equal(p.inactive.size, 0)
  }
  const missing = engine.build([base, { ...profile, face: 92 }, cut])!
  assert.equal(missing.frames.get(1)?.error, 25)
  assert.equal(missing.volume, 36000)
})

test('hole and pocket boundaries are selectable for a real edge finish', () => {
  const hole = feature({ shape: 1, width: 12, cut: true, reference: 1, through: true })
  for (const [fs, edge] of [
    [[base, hole], 301],
    [[base, profile, cut], 1],
  ] as const) {
    const owner = fs.length - 1
    const p = engine.build([...fs])!
    assert(p.edges.some((e) => e.owner === owner && e.code === edge))
    for (const dress of [1, 2]) {
      const result = engine.build([
        ...fs,
        feature({ dress, reference: owner + 1, edge, bevel: 1, radius: 1 }),
      ])!
      assert(result.volume < p.volume)
      assert(result.volume > 0)
      assert(engine.step(result).length > 0)
    }
  }
})

test('an edge created by a chamfer remains editable after saving and reopening', () => {
  const chamfer = feature({ reference: 1, edge: 1, dress: 2, bevel: 4 })
  const p = engine.build([base, chamfer])!
  const edge = p.edges.find((e) => e.owner === 1 && e.code >= 401)
  assert.ok(edge)
  const round = feature({ reference: 2, edge: edge.code, dress: 1, radius: 0.5 })
  const saved = readProject(JSON.stringify({ ...empty(), features: [base, chamfer, round] }))
  const result = engine.build(saved.features)!
  assert(result.volume < p.volume)
  assert(engine.step(result).length > 0)
})

test('finishes on both sides of a countersink stay distinct and reject stale or oversized references', () => {
  const hole = feature({ shape: 1, width: 12, cut: true, reference: 1, through: true })
  const sink = feature({ reference: 2, edge: 301, dress: 2, bevel: 2 })
  const first = [base, hole, sink]
  const p = engine.build(first)!
  const edges = p.edges
    .filter((e) => e.owner === 2)
    .map((e) => e.code)
    .sort()
  assert.deepEqual(edges, [401, 402])
  const round = feature({
    reference: 3,
    edge: 401,
    dress: 1,
    radius: 0.5,
    extra_edges: [{ reference: 3, edge: 402 }],
  })
  const result = engine.build([...first, round])!
  assert(result.volume < p.volume)
  assert(engine.step(result).length > 0)
  assert.throws(() => engine.build([...first, { ...round, edge: 501 }]), /edge/)
  assert.throws(() => engine.build([...first, { ...round, radius: 100 }]), /size|edge/)
  assert.throws(() => engine.build([base, hole, { ...sink, hidden: true }, round]), /edge/)
})
