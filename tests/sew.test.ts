import { feature } from '../src/project.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z: number) => ({ x, y, z })
const faces = (corners: ReturnType<typeof p>[], loops: number[][]) =>
  loops.map((ids) => ({ points: ids.map((i) => ({ ...corners[i] })) }))
const cube = (a = 0, b = 10) =>
  faces(
    [p(a, a, a), p(b, a, a), p(b, b, a), p(a, b, a), p(a, a, b), p(b, a, b), p(b, b, b), p(a, b, b)],
    [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 4, 5, 1],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ],
  )
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, 'Expected ' + b + ' got ' + a)

test('independent faces become a single closed solid even when half the normals are reversed', () => {
  const part = engine.sew(cube())
  assert.equal(part.assembly, false)
  near(part.volume, 1000)
  near(part.area, 600)
  for (const c of part.centroid) near(c, 5)
  assert.deepEqual(part.topology, { shells: 1, voids: 0, euler: 2, patches: 6 })
  assert.equal(part.mesh.vertProperties.length, 8 * 3)
  assert.equal(new Set(part.mesh.source).size, 6)
  assert.equal(engine.boundary(part).shells[0].faces.length, 6)
  assert.match(new TextDecoder().decode(engine.step(part)), /CLOSED_SHELL/)
  assert.equal(engine.stl(part).byteLength, 84 + 12 * 50)
})
test('sewing accepts a split seam and collinear subdivision, keeping each junction', () => {
  const input = cube()
  input[4].points.splice(1, 0, p(4, 10, 0))
  input[1].points.push(p(0, 0, 10))
  const result = engine.sew(input)
  near(result.volume, 1000)
  assert.equal(result.mesh.vertProperties.length, 9 * 3)
  assert.equal(result.topology.euler, 2)
})
test('nearby seam endpoints are snapped only within the requested tolerance', () => {
  const input = cube()
  input[4].points[1].x += 0.00008
  assert.throws(() => engine.sew(input))
  near(engine.sew(input, 0.0001).volume, 1000)
  assert.throws(() => engine.sew(input, 0), /tolerance/)
})
test('a concave face retains the missing corner after sewing', () => {
  const input = faces(
    [
      p(0, 0, 0),
      p(6, 0, 0),
      p(6, 2, 0),
      p(2, 2, 0),
      p(2, 5, 0),
      p(0, 5, 0),
      p(0, 0, 3),
      p(6, 0, 3),
      p(6, 2, 3),
      p(2, 2, 3),
      p(2, 5, 3),
      p(0, 5, 3),
    ],
    [
      [0, 1, 2, 3, 4, 5],
      [6, 7, 8, 9, 10, 11],
      [0, 1, 7, 6],
      [1, 2, 8, 7],
      [2, 3, 9, 8],
      [3, 4, 10, 9],
      [4, 5, 11, 10],
      [5, 0, 6, 11],
    ],
  )
  const part = engine.sew(input.reverse())
  near(part.volume, 54)
  near(part.area, 102)
  assert.equal(part.topology.patches, 8)
  assert.equal(engine.boundary(part).shells[0].faces.filter((f) => f.loops[0].length === 6).length, 2)
})
test('nested surfaces alternate solid, void and island independent of input order', () => {
  const part = engine.sew([...cube(2, 8), ...cube(3, 7), ...cube()])
  near(part.volume, 1000 - 216 + 64)
  assert.deepEqual(part.topology, { shells: 3, voids: 1, euler: 6, patches: 18 })
  const shells = engine.boundary(part).shells
  const cavity = shells.find((s) => s.volume < 0)!
  near(cavity.volume, -216)
  near(shells[cavity.parent - 1].volume, 1000)
  const file = new TextDecoder().decode(engine.step(part))
  assert.match(file, /BREP_WITH_VOIDS/)
  assert.equal(file.match(/=CLOSED_SHELL\(/g)?.length, 3)
})
test('disjoint shells retain two outer components', () => {
  const part = engine.sew([...cube(), ...cube(11, 12)])
  near(part.volume, 1001)
  assert.equal(part.topology.shells, 2)
  assert.equal(part.topology.voids, 0)
})
test('reject openings, repeated uses, pinches, self-crossing loops and nonplanar faces', () => {
  assert.throws(() => engine.sew(cube().slice(1)), /closed manifold/)
  assert.throws(() => engine.sew([...cube(), cube()[0]]), /closed manifold/)
  assert.throws(() => engine.sew([...cube(), ...cube(10, 11)]), /closed manifold/)
  const warped = cube()
  warped[0].points[1].z = 0.1
  assert.throws(() => engine.sew(warped), /polygon/)
  const crossed = cube()
  const [a, b, c, d] = crossed[0].points
  crossed[0].points = [a, b, d, c]
  assert.throws(() => engine.sew(crossed), /polygon/)
})
test('two individually closed surfaces may not cross or overlap', () => {
  assert.throws(() => engine.sew([...cube(), ...cube(5, 15)]), /closed manifold/)
  const inner = cube(2, 8)
  for (const f of inner) for (const q of f.points) q.z -= 2
  assert.throws(() => engine.sew([...cube(), ...inner]), /closed manifold/)
})

test('a displaced first observation does not override consistent corner coordinates', () => {
  const input = cube()
  input[0].points[0].z += 0.00008
  near(engine.sew(input, 0.0001).volume, 1000)
})

test('triangle soup from a through-bore preserves its genus and both annular faces', () => {
  const source = engine.build([feature({ shape: 8, width: 32, length: 14, depth: 18 })])!
  const { vertProperties, triVerts } = source.mesh
  const panels = []
  for (let i = 0; i < triVerts.length; i += 3) {
    const points = []
    for (let k = i; k < i + 3; k++) {
      const offset = triVerts[k] * 3
      points.push(p(vertProperties[offset], vertProperties[offset + 1], vertProperties[offset + 2]))
    }
    if (i % 7 === 0) points.reverse()
    panels.push({ points })
  }
  const sewn = engine.sew(panels)
  assert.equal(sewn.topology.euler, 0)
  near(sewn.volume, source.volume)
  near(sewn.area, source.area)
  assert.equal(engine.boundary(sewn).shells[0].faces.filter((f) => f.loops.length === 2).length, 2)
  assert.match(new TextDecoder().decode(engine.step(sewn)), /CLOSED_SHELL/)
})
