import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const block = [feature({ width: 6, length: 4, depth: 2 })]
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const stacked = [
  { ...origin, x: 100, angle_x: 90, suppressed: true },
  { ...origin, parent: 1, angle_y: 90, mate: 3, spin: 90, travel: 3 },
  { ...origin, x: 10, parent: 2 },
]
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

function verifyShift(base: Part, preview: Part, offsets: number[][]) {
  assert.equal(preview.assembly, true)
  assert.deepEqual(preview.topology, base.topology)
  near(preview.area, base.area)
  near(preview.volume, base.volume)
  assert.deepEqual(preview.mesh.triVerts, base.mesh.triVerts)
  assert.deepEqual(preview.mesh.source, base.mesh.source)
  const seen = new Set<number>()
  for (const [i, j] of base.mesh.triVerts.entries()) {
    const owner = base.mesh.source[Math.floor(i / 3)]
    seen.add(owner)
    for (let k = 0; k < 3; k++) {
      near(preview.mesh.vertProperties[3 * j + k], base.mesh.vertProperties[3 * j + k] + offsets[owner][k])
    }
  }
  assert.equal(seen.size, base.topology.shells)
}

test('explode resolves tilted mates before separating active world origins and leaves source exports unchanged', () => {
  const original = structuredClone(stacked)
  const base = cad.build(block, stacked)!
  const stl = cad.stl(base)
  const poses = cad.placements(stacked, true)
  const preview = cad.exploded(block, stacked, 0, 12)!
  verifyShift(base, preview, [[], [0, 0, -12], [0, 0, 12]])
  assert.equal(cad.boundary(preview).shells.length, 2)
  assert.deepEqual(cad.exploded(block, stacked, 0, 0)!.mesh, base.mesh)
  assert.deepEqual(stacked, original)
  assert.deepEqual(cad.placements(stacked, true), poses)
  assert.deepEqual(cad.stl(base), stl)
  assert.deepEqual(cad.build(block, stacked)!.mesh, base.mesh)
  assert.doesNotMatch(new TextDecoder().decode(cad.step(base)), /NaN|Infinity/)
})

test('axial spacing sorts by world position, resolving tied coordinates in instance order', () => {
  for (const axis of [1, 2, 3]) {
    const delta = [0, 0, 0]
    delta[axis - 1] = 8
    const along = ['x', 'y', 'z'][axis - 1]
    const instances = [{ ...origin, [along]: 10 }, origin, { ...origin, [along]: 10 }]
    const preview = cad.exploded(block, instances, axis, 8)!
    verifyShift(cad.build(block, instances)!, preview, [[0, 0, 0], delta.map((n) => -n), delta])
  }
})

test('radial expansion preserves the center and relative positions for off-center origins', () => {
  const instances = [
    { ...origin, x: 10 },
    { ...origin, x: 20 },
    { ...origin, x: 60 },
  ]
  const preview = cad.exploded(block, instances, 0, 15)!
  verifyShift(cad.build(block, instances)!, preview, [
    [-10, 0, 0],
    [-5, 0, 0],
    [15, 0, 0],
  ])
  near(preview.centroid[0], 30)
})

test('exploding coincident origins uses the stable world X order and validates range and mates', () => {
  const pair = [origin, origin]
  verifyShift(cad.build(block, pair)!, cad.exploded(block, pair, 0, 8)!, [
    [-4, 0, 0],
    [4, 0, 0],
  ])
  for (const items of [[], [origin], [origin, { ...origin, suppressed: true }]])
    assert.throws(() => cad.exploded(block, items, 1, 5), /unsuppressed/i)
  for (const d of [-1, 10001, NaN, Infinity])
    assert.throws(() => cad.exploded(block, pair, 1, d), /separation/i)
  for (const axis of [-1, 4, 1.5, NaN, 4294967296])
    assert.throws(() => cad.exploded(block, pair, axis, 10), /separation/i)
  assert.throws(() => cad.exploded(block, [origin, { ...origin, parent: 2 }], 1, 10), /mate|parent|earlier/i)
})
