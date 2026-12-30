import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const source = feature({
  name: 'Base contour',
  sketch: true,
  shape: 4,
  width: 20,
  length: 10,
  path: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 10 },
    { x: 0, y: 10 },
  ],
})
const trim = feature({
  name: 'Relief',
  sketch: true,
  shape: 4,
  reference: 1,
  sketch_op: 7,
  guide_edge: 1,
  trim_in: 4,
  trim_out: 3,
})
const extend = feature({ name: 'Repair', sketch: true, shape: 4, reference: 2, sketch_op: 8, guide_edge: 2 })
const raise = feature({ profile: 2, depth: 5 })
function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
}
const closePoints = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  assert.equal(a.length, b.length)
  for (let i = 0; i < a.length; i++) near(a[i], b[i])
}

test('a linked two-distance trim uses the end of the numbered edge and exports its five-sided prism', () => {
  const rows = [source, trim, raise]
  const solid = cad.build(rows)!
  near(solid.volume, 970)
  assert.equal(solid.topology.euler, 2)
  assert.equal(cad.boundary(solid).shells[0].faces.length, 7)
  assert.ok(cad.stl(solid).length > 84)
  const step = new TextDecoder().decode(cad.step(solid))
  assert.match(step, /CLOSED_SHELL/)
  assert.doesNotMatch(step, /NaN|Infinity/)
  const result = cad.resolveSketches(rows)[1]
  closePoints(cad.outline(result, 0), [-10, -5, 0, 6, -5, 0, 10, -2, 0, 10, 5, 0, -10, 5, 0])
  const dxf = new TextDecoder().decode(cad.dxf(result))
  assert.match(dxf, /90\n5\n70\n1/)
  const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.deepEqual(doc.features[1].path, [])
  assert.equal(doc.features[1].trim_in, 4)
  assert.throws(() => removeFeature(doc, 0), /dependent/)
  doc.features[0].width = 30
  near(cad.build(doc.features)!.volume, 1470)
  doc.features[1].trim_out = 5
  near(cad.build(doc.features)!.volume, 1450)
})

test('extend removes the chosen flat at the line intersection for both windings and all corner positions', () => {
  for (const path of [source.path, source.path.toReversed()]) {
    const base = { ...source, path, x: 8, y: 4, z: 3, angle: 37 }
    for (const guide_edge of [1, 2, 3, 4]) {
      const rows = [
        base,
        { ...trim, guide_edge },
        { ...extend, guide_edge: (guide_edge % 4) + 1 },
        { ...raise, profile: 3 },
      ]
      const shape = cad.build(rows)!
      near(shape.volume, 1000)
      closePoints(shape.centroid, [8, 4, 5.5])
      const profiles = cad.resolveSketches(rows)
      closePoints(cad.outline(profiles[2], 0), cad.outline(base, 0))
    }
  }
})

test('non-right corners preserve absolute setbacks, support offsets and upstream expressions', () => {
  const tri = {
    ...source,
    parameters: 'width = 12',
    length: 9,
    path: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 0, y: 9 },
    ],
    support: 1,
    angle: 30,
    x: 3,
    y: 4,
  }
  const result = cad.build([tri, { ...trim, trim_in: 2, trim_out: 5 }, raise])!
  // The diagonal has direction (-4/5,3/5), so the removed triangle has area 3 mm².
  near(result.volume, 255)
  const restored = [tri, { ...trim, trim_in: 2, trim_out: 5 }, extend, { ...raise, profile: 3 }]
  near(cad.build(restored)!.volume, 270)
  closePoints(cad.build(restored)!.centroid, cad.build([tri, { ...raise, profile: 1 }])!.centroid)
  const reversed = {
    ...source,
    shape: 4,
    width: 12,
    length: 12,
    path: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 5 },
      { x: 5, y: 5 },
      { x: 5, y: 12 },
      { x: 0, y: 12 },
    ],
  }
  near(
    cad.build([reversed, { ...trim, guide_edge: 3, trim_in: 2, trim_out: 2 }, raise])!.volume,
    (95 + 2) * 5,
  )
})

test('short, parallel, reversed and crossing corner edits are rejected before export', () => {
  const repairs = { ...extend, reference: 1 }
  for (const bad of [
    { ...trim, guide_edge: 0 },
    { ...trim, guide_edge: 5 },
    { ...trim, trim_in: -2 },
    { ...trim, trim_out: 0 },
    { ...trim, trim_in: 20 },
    { ...trim, trim_out: 10 },
    { ...trim, trim_in: 19.999 },
    { ...trim, sketch_offset: 1 },
    { ...trim, trim_in: 0.001 },
    { ...repairs, guide_edge: 1 },
    { ...repairs, trim_in: 2 },
  ]) {
    assert.throws(() => cad.build([source, bad, raise]), /corner|extend|trim/i)
    assert.throws(() => cad.resolveSketches([source, bad]), /corner|extend|trim/i)
  }
  const crossing = {
    ...source,
    width: 10,
    path: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 6, y: 10 },
      { x: 6, y: 1 },
      { x: 4, y: 1 },
      { x: 4, y: 10 },
      { x: 0, y: 10 },
    ],
  }
  assert.throws(() => cad.build([crossing, { ...trim, trim_in: 8, trim_out: 8 }, raise]), /corner|trim/i)
  const reverseRay = {
    ...source,
    width: 10,
    path: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 5, y: 5 },
      { x: 0, y: 10 },
    ],
  }
  assert.throws(() => cad.build([reverseRay, { ...repairs, guide_edge: 3 }, raise]), /corner|extend/i)
  assert.throws(() => cad.build([{ ...source, trim_in: 3 }, trim, raise]), /corner|trim/i)
  assert.throws(() => cad.build([source, trim, { ...extend, trim_out: 1 }]), /corner|extend/i)
  near(cad.build([source, trim, raise])!.volume, 970)
})

test('a closing flat is removable and a trim never exceeds the polyline vertex budget', () => {
  const clipped = {
    ...source,
    path: [
      { x: 0, y: 2 },
      { x: 0, y: 10 },
      { x: 20, y: 10 },
      { x: 20, y: 0 },
      { x: 3, y: 0 },
    ],
  }
  const rows = [clipped, { ...extend, guide_edge: 5, reference: 1 }, raise]
  near(cad.build(rows)!.volume, 1000)
  const result = cad.resolveSketches(rows)[1]
  closePoints(cad.outline(result, 0), [-10, -5, 0, -10, 5, 0, 10, 5, 0, 10, -5, 0])
  const ring = {
    ...source,
    width: 100,
    length: 100,
    path: Array.from({ length: 96 }, (_, i) => ({
      x: Math.cos((i * Math.PI) / 48),
      y: Math.sin((i * Math.PI) / 48),
    })),
  }
  const edge = { ...trim, trim_in: 1, trim_out: 1 }
  assert.throws(() => cad.resolveSketches([ring, edge]), /corner|trim/i)
  assert.equal(cad.resolveSketches([{ ...ring, path: ring.path.slice(0, 95) }, edge])[1].path.length, 96)
})
