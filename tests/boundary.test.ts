import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const box = feature({ width: 12, length: 6, depth: 4 })
function close(actual: number, expected: number, tol = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tol, actual + ' expected ' + expected)
}

test('rebuilt bodies reject vertex and edge contacts, while whole common faces join', () => {
  for (const z of [0, 4]) {
    assert.throws(() => engine.build([box, { ...box, x: 12, y: 6, z }]), /manifold|closed/i)
  }
  const solid = engine.build([box, { ...box, x: 12 }])!
  close(solid.volume, 576)
  assert.equal(solid.topology.shells, 1)
  assert.equal(solid.topology.euler, 2)
})

test('shell counts distinguish a through bore, a sealed cavity and separate occurrences', () => {
  const pocket = feature({ width: 3, length: 2, depth: 2, cut: true, z: 3 })
  const ring = engine.build([box, { ...pocket, through: true }])!
  assert.equal(ring.topology.euler, 0)
  assert.equal(ring.topology.shells, 1)
  const part = engine.build([box, pocket])!
  assert.equal(part.topology.euler, 4)
  assert.equal(part.topology.shells, 2)
  assert.equal(part.topology.voids, 1)
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  const pair = engine.build([box, pocket], [origin, origin])!
  assert.equal(pair.topology.shells, 4)
  assert.equal(pair.topology.voids, 2)
  assert.equal(pair.topology.euler, 8)
})

test('signed moments retain precision far from zero and include the centroidal inertia tensor', () => {
  const p = engine.build([{ ...box, x: 9999, y: -9999, z: 9998, width: 0.02, length: 0.04, depth: 0.03 }])!
  close(p.volume, 0.000024, 1e-13)
  close(p.centroid[2], 9998.015)
  const m = engine.build([{ ...box, x: 10, y: 4, z: 1 }])!
  const [xx, yy, zz, xy, xz, yz] = m.inertia
  close(xx, (288 * (36 + 16)) / 12)
  close(yy, (288 * (144 + 16)) / 12)
  close(zz, (288 * (144 + 36)) / 12)
  for (const v of [xy, xz, yz]) close(v, 0)
  const rotated = engine.build([{ ...box, angle: 45 }])!
  close(rotated.inertia[3], (xx - yy) / 2)
})

test('STL validates directed edge use and orientation, including float32 collapse', () => {
  const p = engine.build([box])!
  const { triVerts: t, vertProperties: v } = p.mesh
  for (const triVerts of [t.slice(3), t.slice().reverse(), new Uint32Array([...t, ...t])]) {
    assert.throws(() => engine.stl({ ...p, mesh: { ...p.mesh, triVerts } }))
  }
  const large = v.map((n) => n + 1e10)
  assert.throws(() => engine.stl({ ...p, mesh: { ...p.mesh, vertProperties: large } }))
  assert.ok(engine.stl(p).length > 84)
})

test('STL refuses separate faces that fuse when rounded to binary32', () => {
  const a = feature({ width: 2, length: 2, depth: 2, x: 9000 })
  const p = engine.build([a, { ...a, x: 9002.0001 }])!
  assert.equal(p.topology.shells, 2)
  assert.throws(() => engine.stl(p))
  assert.ok(engine.stl(engine.build([a, { ...a, x: 9002.01 }])!).length > 84)
})

test('structured planar boundary has ordered outer and hole loops without internal fan edges', () => {
  const p = engine.build([box])!
  const shell = engine.boundary(p).shells[0]
  assert.equal(shell.faces.length, 6)
  const points = new Set<number>()
  const edges = new Set<string>()
  for (const f of shell.faces) {
    assert.equal(f.loops.length, 1)
    const loop = f.loops[0]
    assert.equal(loop.length, 4)
    for (const [i, a] of loop.entries()) {
      points.add(a)
      const b = loop[(i + 1) % 4]
      edges.add(a + ',' + b)
    }
  }
  assert.equal(points.size, 8)
  assert.equal(edges.size, 24)
  for (const key of edges) assert(edges.has(key.split(',').reverse().join(',')))
  const pierced = engine.build([box, feature({ shape: 1, width: 2, cut: true, through: true })])!
  const data = engine.boundary(pierced)
  assert.equal(data.shells.length, 1)
  assert.equal(data.shells[0].faces.filter((f) => f.loops.length === 2).length, 2)
  const cavity = feature({ width: 3, length: 2, depth: 2, z: 3, cut: true })
  const inner = engine.boundary(engine.build([box, cavity])!)
  assert.deepEqual(
    inner.shells.map((s) => s.parent),
    [0, 1],
  )
  assert.equal(inner.shells[1].volume, -12)
  assert.throws(() => engine.boundary({ ...p, mesh: { ...p.mesh, triVerts: p.mesh.triVerts.slice(3) } }))
})
