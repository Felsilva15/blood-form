import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const rectangle = feature({
  name: 'Profile',
  sketch: true,
  shape: 4,
  width: 20,
  length: 10,
  path: [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 1 },
    { x: 0, y: 1 },
  ],
})
const offset = feature({
  name: 'Offset',
  sketch: true,
  shape: 4,
  reference: 1,
  sketch_op: 1,
  sketch_offset: 2,
})
const mirror = feature({
  name: 'Mirror',
  sketch: true,
  shape: 4,
  reference: 1,
  sketch_op: 2,
  guide_edge: 2,
})
const extrude = feature({ profile: 2, depth: 5 })
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected)

test('linked offset in mm follows either winding, source resizing and downstream profile edits', () => {
  for (const path of [rectangle.path, rectangle.path.toReversed()]) {
    const source = { ...rectangle, path }
    const doc = readProject(JSON.stringify({ ...empty(), features: [source, offset, extrude] }))
    const before = JSON.stringify(doc)
    const prism = cad.build(doc.features)!
    near(prism.volume, 24 * 14 * 5)
    assert.equal(prism.topology.euler, 2)
    assert.equal(cad.boundary(prism).shells[0].faces.length, 6)
    assert.ok(cad.stl(prism).length > 84)
    assert.match(new TextDecoder().decode(cad.step(prism)), /CLOSED_SHELL/)
    const sketch = cad.resolveSketches(doc.features)[1]
    near(sketch.width, 24)
    near(sketch.length, 14)
    assert.match(new TextDecoder().decode(cad.dxf(sketch)), /LWPOLYLINE/)
    assert.equal(JSON.stringify(doc), before)
    doc.features[0].width = 26
    doc.features[1].sketch_offset = -1
    near(cad.build(doc.features)!.volume, 24 * 8 * 5)
    assert.throws(() => removeFeature(doc, 0), /dependent/)
    swapFeatures(doc.features, 0, 1)
    assert.throws(() => cad.build(doc.features), /Offset/)
  }
})

test('a mirrored sketch uses a numbered source edge on its rotated support', () => {
  const source = { ...rectangle, x: 5, y: 7, angle: 90, z: 2 }
  const rows = [source, mirror, extrude]
  const solid = cad.build(rows)!
  near(solid.centroid[0], 5)
  near(solid.centroid[1], 27)
  near(solid.centroid[2], 4.5)
  const line = cad.outline(cad.resolveSketches(rows)[1], 0)
  ;[10, 37, 0, 10, 17, 0, 0, 17, 0, 0, 37, 0].forEach((n, i) => near(line[i], n))
  near(cad.build([source, { ...mirror, guide_edge: 4 }, extrude])!.centroid[1], -13)
})

test('offsets reject collapsed, reversed or crossing edges and mirror requires a guide', () => {
  for (const sketch_offset of [0, -5, -10, -11, 10001]) {
    assert.throws(() => cad.build([rectangle, { ...offset, sketch_offset }, extrude]), /Offset/)
  }
  for (const guide_edge of [0, 5]) {
    assert.throws(() => cad.build([rectangle, { ...mirror, guide_edge }, extrude]), /Mirror/)
  }
  assert.throws(() => cad.build([offset]), /Offset/)
  assert.throws(() => cad.build([rectangle, { ...offset, path: rectangle.path }]), /Offset/)
  assert.throws(() => cad.build([{ ...rectangle, shape: 0 }, mirror]), /Mirror/)
  assert.throws(() => cad.outline(offset, 0))
  near(cad.build([rectangle, mirror, extrude])!.volume, 1000)
})

test('a chain tracks a solved profile on a side plane and suppresses with its source', () => {
  const source = {
    ...rectangle,
    support: 1,
    z: 7,
    angle: 30,
    constraints: [
      { kind: 5, a: 0 },
      { kind: 1, a: 0, b: 1 },
      { kind: 2, a: 1, b: 2 },
      { kind: 1, a: 2, b: 3 },
      { kind: 2, a: 3, b: 0 },
      { kind: 3, a: 0, b: 1, value: 20 },
      { kind: 3, a: 1, b: 2, value: 10 },
    ],
  }
  const rows = [source, offset, { ...mirror, reference: 2 }, { ...extrude, profile: 3 }]
  const part = cad.build(rows)!
  near(part.volume, 24 * 14 * 5)
  assert.deepEqual(part.frames.get(2), part.frames.get(0))
  near(cad.resolveSketches(rows)[2].x, 24 * Math.cos(Math.PI / 6))
  source.constraints[5].value = 18
  near(cad.build(rows)!.volume, 22 * 14 * 5)
  source.hidden = true
  assert.equal(cad.build(rows), null)
  assert.equal(cad.resolveSketches(rows)[2].hidden, true)
})

test('distance to the offset line is independent of adjoining edge length and slope', () => {
  const source = {
    ...rectangle,
    width: 3,
    length: 4,
    path: [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 0, y: 4 },
    ],
  }
  const rows = [source, { ...offset, sketch_offset: 1 }, extrude]
  const line = cad.outline(cad.resolveSketches(rows)[1], 0)
  ;[-2.5, -3, 0, 3.5, -3, 0, -2.5, 5, 0].forEach((n, i) => near(line[i], n))
  near(cad.build(rows)!.volume, (6 * 8 * 5) / 2)
  assert.throws(() => cad.build([source, { ...offset, sketch_offset: -1 }, extrude]), /collapses/)
  assert.throws(() => cad.resolveSketches([source, { ...mirror, guide_edge: 4 }]), /mirror edge/)
})

const tilted = feature({ name: 'Tilt', datum: 5, dir_x: 3, dir_z: 4, x: 2, y: -1, z: 7 })
const projection = feature({
  name: 'Projection',
  sketch: true,
  shape: 4,
  sketch_op: 3,
  reference: 1,
  reference_b: 2,
})
test('orthogonal projection preserves target coordinates, foreshortening and chained links', () => {
  const source = { ...rectangle, x: 5, y: 2, z: 1, length: 15 }
  const rows = [source, tilted, projection, { ...extrude, profile: 3, depth: 4 }]
  const part = cad.build(rows)!
  near(part.volume, 20 * 15 * 0.8 * 4)
  const frame = part.frames.get(2)!
  assert.deepEqual(frame, part.frames.get(1))
  ;[8, 2, 5].forEach((n, i) => near(part.centroid[i], n))
  const resolved = cad.resolveSketches(rows)[2]
  near(resolved.x, 6)
  near(resolved.y, 3)
  near(resolved.width, 16)
  near(resolved.length, 15)
  assert.match(new TextDecoder().decode(cad.dxf(resolved)), /LWPOLYLINE/)
  assert.equal(cad.boundary(part).shells[0].faces.length, 6)
  assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
  assert.ok(cad.stl(part).length > 84)
  const chained = [...rows.slice(0, 3), { ...offset, reference: 3 }, { ...extrude, profile: 4, depth: 4 }]
  near(cad.build(chained)!.volume, 20 * 19 * 4)
  const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.throws(() => removeFeature(doc, 1), /dependent/)
  doc.features[1].dir_x = 0
  near(cad.build(doc.features)!.volume, 20 * 15 * 4)
})

test('a tilted source projects onto principal planes and rejects an edge-on target', () => {
  const source = { ...rectangle, reference: 1, angle: 90, x: 5, y: 2 }
  const project = { ...projection, reference: 2, reference_b: 0 }
  const rows = [tilted, source, project, { ...extrude, profile: 3, depth: 4 }]
  const top = cad.build(rows)!
  near(top.volume, 20 * 10 * 0.8 * 4)
  ;[6, 1, 2].forEach((n, i) => near(top.centroid[i], n))
  project.support_b = 2
  const right = cad.build(rows)!
  near(right.volume, 20 * 10 * 0.6 * 4)
  ;[2, 1, 4].forEach((n, i) => near(right.centroid[i], n))
  project.support_b = 1
  assert.throws(() => cad.build(rows), /edge-on/)
  assert.throws(() => cad.resolveSketches(rows), /edge-on/)
  assert.throws(
    () => cad.build([rectangle, { ...tilted, datum: 3, dir_x: 0, dir_z: 1 }, projection]),
    /plane/,
  )
  assert.throws(() => cad.build([rectangle, { ...projection, reference_b: 2 }]), /plane/)
})

test('suppressing an upstream support also suppresses the projection on a separate plane', () => {
  const support = feature({ datum: 1, z: 2 })
  const source = { ...rectangle, reference: 1 }
  const derived = { ...projection, reference: 2, reference_b: 0 }
  const rows = [support, source, derived, { ...extrude, profile: 3 }]
  near(cad.build(rows)!.volume, 1000)
  support.hidden = true
  assert.equal(cad.build(rows), null)
  assert.equal(cad.resolveSketches(rows)[2].hidden, true)
  support.hidden = false
  near(cad.build(rows)!.volume, 1000)
})
