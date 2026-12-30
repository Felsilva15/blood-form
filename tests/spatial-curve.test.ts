import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const square = feature({ sketch: true, width: 2, length: 2 })
const spin = feature({ datum: 22, width: 40, pitch: 16, turns: 1.25 })
const spine = feature({
  datum: 23,
  rail: [
    { x: 0, y: 0, z: 20 },
    { x: 30, y: 0, z: 20 },
    { x: 30, y: 20, z: 40 },
  ],
})
const sweep = feature({ profile: 1, reference_c: 2, form: 4 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const same = (actual: number[], goal: number[]) => {
  assert.equal(actual.length, goal.length)
  goal.forEach((v, i) => near(actual[i], v))
}

test('a fractional helix has a controlled pitch and handedness even on Front', () => {
  for (const reverse of [false, true]) {
    const guide = { ...spin, support: 1, reverse }
    assert.equal(cad.build([guide]), null)
    const curve = cad.curvePaths([guide])[0]
    assert.equal(curve.index, 0)
    assert.equal(curve.vertices.length, 41 * 3)
    same(curve.vertices.slice(0, 3), [20, 0, 0])
    same(curve.vertices.slice(-3), [0, -20, reverse ? -20 : 20])
    const path = new TextDecoder().decode(cad.curveDxf([guide], 0))
    assert.match(path, /POLYLINE/)
    assert.equal(path.match(/\bVERTEX\b/g)?.length, 41)
    assert.doesNotMatch(path, /NaN|Infinity/)
  }
})

test('sweep along a helix tracks edits, remains closed, and exports the visible part', () => {
  const fs = [square, spin, sweep]
  const p = cad.build(fs)!
  const length = 40 * Math.hypot(40 * Math.sin(Math.PI / 32), 0.5)
  near(p.volume, 4 * length)
  same(p.frames.get(2)!.origin, [-20, 20, 20])
  assert.equal(p.topology.euler, 2)
  assert.equal(new TextDecoder().decode(cad.step(p)).match(/=CLOSED_SHELL\(/g)?.length, 1)
  const doc = readProject(JSON.stringify({ ...empty(), features: fs }))
  assert.throws(() => removeFeature(doc, 1))
  swapFeatures(doc.features, 0, 1)
  doc.features[0].pitch = 32
  near(cad.build(doc.features)!.volume, 160 * Math.hypot(40 * Math.sin(Math.PI / 32), 1))
  doc.features[0].hidden = true
  assert.equal(cad.build(doc.features), null)
  assert.deepEqual(cad.curvePaths(doc.features), [])
})

test('a spatial spline interpolates its endpoints and transforms all three coordinates', () => {
  const fs = [square, spine, sweep]
  const path = cad.curvePaths(fs)[0].vertices
  same(path.slice(0, 3), [0, 0, 0])
  same(path.slice(24 * 3, 25 * 3), [15, 2.5, 20])
  same(path.slice(-3), [30, 20, 40])
  const p = cad.build(fs)!
  same(p.frames.get(2)!.origin, [30, 20, 40])
  assert.equal(p.topology.euler, 2)
  const dxf = new TextDecoder().decode(cad.curveDxf(fs, 1))
  assert.match(dxf, /SPLINE/)
  assert.doesNotMatch(dxf, /POLYLINE/)
})

test('a bridge interpolates positions and follows the axes of its two reference frames', () => {
  const start = feature({ datum: 3, x: 10, y: 2, z: 1 })
  const end = feature({ datum: 5, x: 30, y: 12, z: 41, dir_x: 1, dir_z: 0 })
  const join = feature({ datum: 24, reference: 1, reference_b: 2, width: 10, length: 10 })
  const rows = [start, end, join, square, { ...sweep, profile: 4, reference_c: 3 }]
  const curve = cad.curvePaths(rows)[0].vertices
  same(curve.slice(0, 3), [10, 2, 1])
  same(curve.slice(-3), [30, 12, 41])
  same(curve.slice(72, 75), [16.25, 7, 24.75])
  const p = cad.build(rows)!
  same(p.frames.get(4)!.origin, [20, 10, 40])
  rows[1].x += 15
  same(cad.build(rows)!.frames.get(4)!.origin, [35, 10, 40])
  rows[1].hidden = true
  assert.equal(cad.build(rows), null)
})

test('malformed rails, vanishing tangents, obstructions and invalid curve dependencies fail safely', () => {
  for (const f of [
    { ...spin, pitch: 0 },
    { ...spin, turns: 2.1 },
    { ...spin, reference: 3 },
    { ...spine, rail: spine.rail.slice(1) },
    { ...spine, rail: [{ x: 0, y: 0, z: 0 }, ...spine.rail.slice(1)] },
    {
      ...spine,
      rail: [
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
      ],
    },
    feature({ datum: 24, reference: 1, reference_b: 1 }),
  ])
    assert.throws(() => cad.build([f]))
  for (const bad of [square, { ...spin, pitch: 1 }, { ...spin, width: 1, pitch: 3 }])
    assert.throws(() => cad.build([square, bad, sweep]))
  assert.throws(() => cad.build([square, spine, { ...sweep, rail: spine.rail }]))
  assert.throws(() => cad.curveDxf([square], 0))
})
