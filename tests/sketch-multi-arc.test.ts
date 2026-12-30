import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const open = (points: number[][]) => {
  const vertices = points.flatMap(([x, y, b]) => [10, x, 20, y, 42, b])
  const records = [
    0,
    'SECTION',
    2,
    'ENTITIES',
    0,
    'LWPOLYLINE',
    90,
    points.length,
    70,
    1,
    ...vertices,
    0,
    'ENDSEC',
    0,
    'EOF',
  ]
  return readProject(cad.importDxf(new TextEncoder().encode(records.join('\n') + '\n')))
}
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-7)
const slot = () =>
  open([
    [13, -4, 0],
    [37, -4, 1],
    [37, 8, 0],
    [13, 8, 1],
  ])

test('multi-arc DXF preserves signed circular edges and straight edges through file edits', () => {
  const original = open([
    [2, 4, 0.25],
    [32, 4, -0.3],
    [32, 16, 0],
    [2, 16, 0.1],
  ])
  assert.deepEqual(
    original.features.map((f) => f.guide_edge),
    [0, 1, 2, 4],
  )
  const doc = readProject(JSON.stringify(original))
  assert.deepEqual(doc, original)
  doc.features[0].angle = 31
  doc.features[1].arc_height = -4.5
  const resolved = cad.resolveSketches(doc.features)
  const file = cad.dxf(resolved[3])
  const copy = readProject(cad.importDxf(file))
  assert.deepEqual(
    copy.features.map((f) => f.guide_edge),
    [0, 1, 2, 4],
  )
  for (let i = 1; i < 4; i++) near(doc.features[i].arc_height, copy.features[i].arc_height)
  const extrude = feature({ profile: 4, depth: 3 })
  const part = cad.build([...doc.features, extrude])!
  assert.equal(part.topology.euler, 2)
  near(cad.build([...copy.features, extrude])!.volume, part.volume)
  assert.equal(cad.boundary(part).shells.length, 1)
  assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
  assert.equal(original.features[0].angle, 0)
})

test('multi-arc DXF never writes semicircle bulges beyond the supported sweep after rotation', () => {
  const doc = open([
    [27.32248760883882, -1.8686147434492022, 0],
    [49.414604091697385, 7.508932340293368, 1],
    [44.7258305498261, 18.554990581722656, 0],
    [22.633714066967535, 9.177443497980082, 1],
  ])
  const file = cad.dxf(cad.resolveSketches(doc.features)[2])
  const copy = readProject(cad.importDxf(file))
  assert.equal(copy.features.length, 3)
  for (const f of copy.features.slice(1)) near(f.arc_height, -6)
})

test('multi-arc DXF checks the transport against the materialized outline', () => {
  const f = cad.resolveSketches(slot().features)[2]
  const marks = (
    f as typeof f & { arc_segments: { arc_edge: number; arc_rise: number; arc_spans: number }[] }
  ).arc_segments
  assert.deepEqual(
    marks.map((m) => m.arc_edge),
    [2, 49],
  )
  const bad = [
    { ...f, arc_segments: marks.slice(0, 1) },
    { ...f, arc_segments: [marks[1], marks[0]] },
    { ...f, arc_segments: [marks[0], { ...marks[1], arc_rise: 1 }] },
    { ...f, arc_edge: 2 },
    { ...f, spline_edge: 4 },
  ]
  for (const altered of bad) assert.throws(() => cad.dxf(altered))
  f.path[71].y += 0.05
  assert.throws(() => cad.dxf(f))
})

test('multi-arc source links survive reordering, suppression and dependency guards', () => {
  const doc = slot()
  const rows = doc.features
  rows.push(feature({ profile: 3, depth: 2 }))
  const before = cad.build(rows)!
  const extra = feature({ name: 'Extra', shape: 1, width: 3, sketch: true })
  rows.push(extra)
  swapFeatures(rows, 3, 4)
  swapFeatures(rows, 2, 3)
  assert.equal(rows[3].reference, 2)
  assert.equal(rows[4].profile, 4)
  near(cad.build(rows)!.volume, before.volume)
  assert.throws(() => removeFeature(doc, 1))
  removeFeature(doc, 2)
  assert.equal(rows[3].profile, 3)
  rows[1].hidden = true
  assert.equal(cad.build(rows), null)
  rows[1].hidden = false
  rows[2].guide_edge = rows[1].guide_edge
  assert.throws(() => cad.build(rows), /arc/i)
})
