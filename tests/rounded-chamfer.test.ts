import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'
import { startQueries } from '../src/queries.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)

const corners = (reference: number, radius: number) =>
  feature({
    reference,
    dress: 1,
    edge: 201,
    radius,
    extra_edges: [202, 203, 204].map((edge) => ({ reference, edge })),
  })
const block = feature({ width: 60, length: 60, depth: 26 })
const pocket = feature({ width: 36, length: 36, depth: 16, reference: 1, cut: true })

test('toggling an exterior chamfer preserves the shell opening on straight walls and corners', async () => {
  const query = await startQueries(wasm)
  const base = [feature({ width: 30, length: 20, depth: 8 }), corners(1, 2)]
  const shell = feature({ name: 'Shell 1', shell_kind: 2, open_face: 1, thickness: 1 })
  const chamfer = feature({
    dress: 2,
    reference: 1,
    edge: 1,
    bevel: 1,
    extra_edges: [2, 3, 4, 465, 565, 665, 765].map((edge) => ({ reference: edge < 400 ? 1 : 2, edge })),
  })
  const plain = cad.build([...base, { ...chamfer, hidden: true }, shell])!
  const cavity = cad.build(base)!.volume - plain.volume
  for (const rim of [chamfer, { ...chamfer, bevel: 0.5 }, { ...chamfer, extra_edges: [] }]) {
    const rows = [...base, rim, shell]
    const part = cad.build(rows)!
    assert.ok(part.volume < plain.volume)
    assert.ok(Math.abs(cad.build([...base, rim])!.volume - part.volume - cavity) < 1e-6)
    // Just below the lip, sample both sides of the straight wall and R1 arc.
    const hits = query.solidPoints(rows, [
      { x: 13.95, y: 0, z: 7.9 },
      { x: 14.05, y: 0, z: 7.9 },
      { x: 13.67, y: 8.67, z: 7.9 },
      { x: 13.74, y: 8.74, z: 7.9 },
    ])
    assert.deepEqual(
      hits.map((hit) => hit.classification),
      ['outside', 'inside', 'outside', 'inside'],
    )
    for (const raw of [cad.importStep(cad.step(part)), cad.importStl(cad.stl(part))]) {
      const copy = cad.build(readProject(raw).features)!
      assert.deepEqual([copy.topology.shells, copy.topology.voids, copy.topology.euler], [1, 0, 2])
      assert.ok(Math.abs(copy.volume - part.volume) < 0.001)
    }
  }
  assert.throws(() => cad.build([...base, { ...chamfer, bevel: 1.1 }, shell]), /rim chamfer cuts through/)
})

test('rounded chamfer keeps the tangent stations, planar supports and closed STEP and STL output', () => {
  const features = [block, pocket, corners(2, 5), corners(1, 3)]
  const p = cad.build(features)!
  for (const cap of [65, 66]) {
    const picks = [3, 4, 665, 765, 1, 2, 465, 565].map((key) => {
      const edge = cap === 65 ? key : key + (key < 400 ? 100 : 1)
      const reference = edge < 400 ? 1 : 4
      assert.ok(p.edges.some((e) => e.owner === reference - 1 && e.code === edge))
      return { reference, edge }
    })
    const [first, ...extra_edges] = picks
    const bevel = feature({ ...first, dress: 2, bevel: 1, extra_edges })
    const saved = readProject(JSON.stringify({ ...empty(), features: [...features, bevel] }))
    const part = cad.build(saved.features)!
    assert.equal(part.topology.shells, 1)
    assert.equal(part.topology.euler, 2)
    assert.equal([...part.frames.values()].filter((f) => f.face?.owner === 4).length, 4)
    const xyz = part.mesh.vertProperties
    const radii: number[] = []
    const top = cap === 65 ? 26 : 0
    for (let k = 0; k < xyz.length; k += 3) {
      if (Math.abs(xyz[k + 2] - top) > 1e-7) continue
      const x = Math.abs(xyz[k]) - 27
      const y = Math.abs(xyz[k + 1]) - 27
      if (x >= -1e-7 && y >= -1e-7) radii.push(Math.hypot(x, y))
    }
    // 32 chord intervals plus both tangent points on each quarter.
    assert.equal(radii.length, 132)
    for (const r of radii) assert.ok(Math.abs(r - 2) < 1e-7)
    const bytes = cad.stl(part)
    assert.equal(bytes.byteLength, 84 + 50 * (part.mesh.triVerts.length / 3))
    const restored = cad.build(readProject(cad.importStep(cad.step(part))).features)!
    assert.deepEqual(restored.topology, part.topology)
    assert.ok(Math.abs(restored.volume - part.volume) < 1e-7)
  }
})
