import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ width: 50, length: 20, depth: 5 })
const tool = feature({ width: 6, length: 6, depth: 8, z: -1, dx: 20, nx: 2, intersect: true })

test('Intersect uses the union of repeated tools, even in subsequent booleans', () => {
  const common = engine.build([plate, tool])!
  assert.equal(common.topology.shells, 2)
  assert(Math.abs(common.volume - 360) < 1e-8)
  const cut = feature({ shape: 0, width: 2, length: 2, x: 10, through: true, cut: true })
  const drilled = engine.build([plate, tool, cut])!
  assert.equal(drilled.topology.euler, 2)
  assert(Math.abs(drilled.volume - 340) < 1e-8)
  assert.equal(new TextDecoder().decode(engine.step(drilled)).match(/=MANIFOLD_SOLID_BREP\(/g)?.length, 2)
  assert(engine.stl(drilled).length > 84)
})

test('overlapping repeated tools do not subtract the common volume twice', () => {
  const p = engine.build([plate, { ...tool, width: 8, length: 8, dx: 4 }])!
  assert(Math.abs(p.volume - 480) < 1e-8)
  assert.equal(p.topology.shells, 1)
  assert.equal(p.topology.patches, 6)
})

test('polar intersection includes all four arms, with face ownership for each tool', () => {
  const p = engine.build([plate, { ...tool, width: 4, length: 4, dx: 7, nx: 4, polar: true }])!
  assert.equal(p.topology.shells, 4)
  assert(Math.abs(p.volume - 320) < 1e-8)
  assert.deepEqual(new Set(p.mesh.source), new Set([0, 1]))
})

test('welding respects spatial distance across cell boundaries for near-contact faces', () => {
  for (const offset of [0, 0.000000003, 0.000000007, 300, 999]) {
    const a = { ...plate, x: offset }
    const b = { ...plate, x: offset + 30 + 8e-9, width: 10, length: 10 }
    const p = engine.build([a, b])!
    assert.equal(p.topology.shells, 1)
    assert(Math.abs(p.volume - 5500) < 1e-5)
    assert(engine.step(p).length > 0)
    assert.equal(engine.build([a, { ...b, x: offset + 30 + 2e-8 }])!.topology.shells, 2)
  }
})

test('reject a tool flagged as both intersection and cut', () => {
  assert.throws(() => engine.build([plate, { ...tool, cut: true }]), /either|operation/i)
})
