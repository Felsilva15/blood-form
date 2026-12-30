import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const pad = feature({ name: 'Seed', sketch: true, width: 6, length: 4, x: 4, y: -1 })
const grid = feature({
  name: 'Grid',
  sketch: true,
  sketch_op: 4,
  reference: 1,
  nx: 3,
  ny: 2,
  dx: 14,
  dy: 10,
})
const raise = feature({ name: 'Pads', profile: 2, depth: 5 })
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, x + ' differs from ' + y)

test('a linked sketch grid drives every pad, outline and DXF loop without replacing the seed', () => {
  const rows = [pad, grid, raise]
  const before = JSON.stringify(rows)
  const part = cad.build(rows)!
  near(part.volume, 6 * 4 * 5 * 6)
  near(part.centroid[0], 4)
  near(part.centroid[1], -1)
  near(part.box.min[0], 4 - 14 - 3)
  near(part.box.max[1], -1 + 5 + 2)
  assert.equal(part.topology.shells, 6)
  assert.equal(part.topology.euler, 12)
  assert.equal(cad.boundary(part).shells.length, 6)
  assert.equal(new TextDecoder().decode(cad.step(part)).match(/=CLOSED_SHELL\(/g)?.length, 6)
  assert.ok(cad.stl(part).length > 84)
  const resolved = cad.resolveSketches(rows)[1]
  const loops = cad.outlines(resolved, 0)
  assert.equal(loops.length, 6)
  assert.deepEqual(loops[0], cad.outline(resolved, 0))
  for (let i = 0; i < loops.length; i++) {
    const p = loops[i]
    near(p[0] - loops[0][0], (i % 3) * 14)
    near(p[1] - loops[0][1], Math.floor(i / 3) * 10)
  }
  assert.equal(new TextDecoder().decode(cad.dxf(resolved)).match(/LWPOLYLINE/g)?.length, 6)
  assert.equal(JSON.stringify(rows), before)
  const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.throws(() => removeFeature(doc, 0), /dependent/)
  assert.throws(() => removeFeature(doc, 1), /dependent/)
  doc.features[0].width = 8
  near(cad.build(doc.features)!.volume, 8 * 4 * 5 * 6)
  doc.features[0].hidden = true
  assert.equal(cad.build(doc.features), null)
  assert.ok(cad.resolveSketches(doc.features)[1].hidden)
})

test('a circular sketch pattern rotates linked polylines in the local frame of a side plane', () => {
  const seed = feature({
    sketch: true,
    shape: 4,
    support: 1,
    z: 3,
    width: 6,
    length: 4,
    path: [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 4 },
      { x: 0, y: 4 },
    ],
  })
  const offset = feature({ sketch: true, shape: 4, sketch_op: 1, reference: 1, sketch_offset: 1 })
  const ring = { ...grid, shape: 4, reference: 2, polar: true, nx: 4, ny: 1, dx: 20 }
  const rows = [seed, offset, ring, { ...raise, profile: 3 }]
  const part = cad.build(rows)!
  near(part.volume, 4 * 8 * 6 * 5)
  near(part.box.max[0], 24)
  near(part.box.max[2], 24)
  assert.equal(part.topology.shells, 4)
  assert.deepEqual(part.frames.get(2), part.frames.get(0))
  const resolved = cad.resolveSketches(rows)[2]
  const loops = cad.outlines(resolved, 0)
  assert.equal(loops.length, 4)
  for (let i = 0; i < loops[0].length; i += 3) {
    near(loops[1][i], -loops[0][i + 1])
    near(loops[1][i + 1], loops[0][i])
  }
  near(cad.build([{ ...seed, width: 8 }, ...rows.slice(1)])!.volume, 4 * 10 * 6 * 5)
})

test('the same pattern can cut each opening through a plate and preserve analytic DXF circles', () => {
  const base = feature({ width: 80, length: 60, depth: 8 })
  const cut = { ...raise, profile: 3, cut: true, through: true }
  const rows = [base, pad, { ...grid, reference: 2 }, cut]
  const part = cad.build(rows)!
  near(part.volume, (80 * 60 - 6 * 6 * 4) * 8)
  assert.equal(part.topology.euler, -10)
  const circles = cad.resolveSketches([
    { ...pad, shape: 1 },
    { ...grid, shape: 1 },
  ])[1]
  assert.equal(cad.outlines(circles, 0).length, 6)
  assert.equal(new TextDecoder().decode(cad.dxf(circles)).match(/\nCIRCLE\n/g)?.length, 6)
  const square = cad.resolveSketches([{ ...pad, equal: true }, grid])[1]
  near(square.width, 6)
  near(square.length, 6)
})

test('empty, nested, oversized and mixed sketch patterns fail before geometry is committed', () => {
  for (const patch of [
    { nx: 1, ny: 1 },
    { nx: 0 },
    { nx: 65 },
    { nx: 9, ny: 8 },
    { dx: 0 },
    { dy: -1 },
    { polar: true },
    { sketch: false },
    { guide_edge: 1 },
    { sketch_offset: 1 },
    { reference: 2 },
  ]) {
    assert.throws(() => cad.build([pad, { ...grid, ...patch }, raise]), /Grid/)
  }
  assert.throws(() => cad.build([pad, grid, { ...grid, reference: 2 }]), /pattern/i)
  for (const patch of [{ nx: 2 }, { polar: true }, { nx: 2, pattern_guide: 1 }, { form: 2 }]) {
    assert.throws(() => cad.build([pad, grid, { ...raise, ...patch }]), /pattern/i)
  }
  assert.throws(() => cad.outlines(grid, 0))
  assert.throws(() => cad.outlines({ ...pad, nx: 65 }, 0))
  assert.equal(cad.outlines({ ...pad, nx: 64 }, 0).length, 64)
  near(cad.build([pad, grid, raise])!.volume, 6 * 4 * 5 * 6)
})

test('projected pattern follows parameter edits and both links across a history reorder', () => {
  const source = feature({
    name: 'Window',
    sketch: true,
    shape: 4,
    width: 8,
    length: 5,
    parameters: 'let span = 10\nwidth = span',
    path: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 5 },
      { x: 0, y: 5 },
    ],
  })
  const plane = feature({ name: 'Tilt', datum: 5, dir_x: 3, dir_z: 4 })
  const projected = feature({
    name: 'Shadow',
    sketch: true,
    shape: 4,
    sketch_op: 3,
    reference: 1,
    reference_b: 2,
  })
  const patterned = { ...grid, shape: 4, reference: 3 }
  const doc = readProject(
    JSON.stringify({ ...empty(), features: [source, plane, projected, patterned, { ...raise, profile: 4 }] }),
  )
  const rows = doc.features
  const part = cad.build(rows)!
  near(part.volume, 10 * 5 * 0.8 * 6 * 5)
  assert.equal(part.topology.shells, 6)
  assert.deepEqual(part.frames.get(3), part.frames.get(1))
  const resolved = cad.resolveSketches(rows)
  near(resolved[3].width, 8)
  assert.equal(resolved[2].reference, 2)
  assert.equal(resolved[2].reference_b, 0)
  assert.equal(resolved[2].support_b, 0)
  assert.equal(cad.outlines(resolved[3], 0).length, 6)
  assert.throws(() => removeFeature(doc, 0), /dependent/)
  assert.throws(() => removeFeature(doc, 1), /dependent/)
  swapFeatures(rows, 0, 1)
  assert.equal(rows[2].reference, 2)
  assert.equal(rows[2].reference_b, 1)
  near(cad.build(rows)!.volume, part.volume)
  rows[1].parameters = 'let span = 12\nwidth = span'
  near(cad.resolveSketches(rows)[3].width, 9.6)
  near(cad.build(rows)!.volume, 12 * 5 * 0.8 * 6 * 5)
  for (const i of [0, 1, 2, 3]) {
    rows[i].hidden = true
    assert.equal(cad.build(rows), null)
    assert.equal(cad.resolveSketches(rows)[3].hidden, true)
    rows[i].hidden = false
  }
  swapFeatures(rows, 2, 3)
  assert.throws(() => cad.build(rows), /Grid/)
  swapFeatures(rows, 2, 3)
  near(cad.build(rows)!.volume, 12 * 5 * 0.8 * 6 * 5)
})
