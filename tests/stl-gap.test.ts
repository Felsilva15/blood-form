import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))

function pair(gap: number, x = 0.5, y = 0, angle = 0, tilt = 0, height = 6) {
  const s = Math.sin((tilt * Math.PI) / 180)
  const c = Math.cos((tilt * Math.PI) / 180)
  const base = { x: height - 6 * s, y: 0, z: height - 6 * c, angle: 0, angle_y: tilt }
  const other = {
    x: height + c * x + s * gap,
    y,
    z: height - s * x + c * gap,
    angle,
    angle_y: tilt,
    component: 1,
  }
  const p = cad.build(
    [feature({ width: 24, length: 24, depth: 6 })],
    [base, other],
    [{ name: 'Spacer', material: 'Steel', features: [feature({ width: 18, length: 18, depth: 3 })] }],
  )!
  assert.equal(p.topology.shells, 2)
  return p
}

test('STL rejects collapsed plane clearances without any coincident rounded vertices', () => {
  for (const p of [pair(1e-7), pair(1e-7, 20.999), pair(1e-4, 0.5, 0, 0, 0, 9000)]) {
    assert.throws(() => cad.stl(p))
  }
})

test('STL tests oblique planes and allows both intentional contact and a surviving gap', () => {
  for (const tilt of [-90, -45, 0, 45, 90, 180]) {
    assert.throws(() => cad.stl(pair(1e-5, 0, 0.5, 0, tilt, 9000)), String(tilt))
    for (const gap of [0, 1e-12, 0.01]) {
      assert.ok(cad.stl(pair(gap, 0, 0.5, 0, tilt, 9000)).length > 84)
    }
  }
})

test('STL allows disjoint projections even inside overlapping bounds, and edge-only contact', () => {
  assert.ok(cad.stl(pair(1e-7, 20, 20, 45)).length > 84)
  assert.ok(cad.stl(pair(1e-7, 21)).length > 84)
  assert.throws(() => cad.stl(pair(1e-7, 18, 18, 45)))
})

test('STL protects a thin wall between an offset cavity and the outside of a single part', () => {
  const stock = feature({ width: 24, length: 24, depth: 6, z: 8994 })
  for (const thickness of [0.0001, 0.001]) {
    const voidTool = feature({ width: 18, length: 18, depth: 3, x: 0.5, z: 9000 - thickness, cut: true })
    const part = cad.build([stock, voidTool])!
    assert.equal(part.topology.voids, 1)
    if (thickness === 0.0001) assert.throws(() => cad.stl(part))
    else assert.ok(cad.stl(part).length > 84)
  }
})
