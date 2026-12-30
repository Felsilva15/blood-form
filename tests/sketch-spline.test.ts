import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const seed = feature({
  name: 'Blank',
  sketch: true,
  shape: 4,
  width: 24,
  length: 10,
  path: [
    { x: 0, y: 0 },
    { x: 24, y: 0 },
    { x: 24, y: 10 },
    { x: 0, y: 10 },
  ],
})
const spline = feature({
  name: 'Spline',
  sketch: true,
  shape: 4,
  reference: 1,
  sketch_op: 6,
  guide_edge: 1,
  spline_start: -8,
  spline_end: -4,
})
const pad = feature({ name: 'Pad', profile: 2, depth: 4 })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const drawing = (row: typeof seed) => new TextDecoder().decode(cad.dxf(row))
const expectedVolume = (width: number) => width * (10 + 3 * (1 - 1 / (48 * 48))) * 4

test('a linked cubic interpolates endpoints, follows seed dimensions and extrudes a closed result', () => {
  const rows = [seed, spline, pad]
  const initial = JSON.stringify(rows)
  const part = cad.build(rows)!
  near(part.volume, expectedVolume(24))
  assert.equal(part.topology.euler, 2)
  assert.equal(cad.boundary(part).shells.length, 1)
  assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
  assert.ok(cad.stl(part).length > 84)
  const resolved = cad.resolveSketches(rows)[1]
  const outline = cad.outline(resolved, 0)
  assert.equal(outline.length, 51 * 3)
  for (let i = 0; i <= 48; i++) {
    const t = i / 48
    near(outline[i * 3], 24 * t - 12)
    near(outline[i * 3 + 1], -5 - 24 * t + 36 * t * t - 12 * t * t * t)
  }
  assert.equal(JSON.stringify(rows), initial)
  const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.equal(doc.features[1].spline_start, -8)
  assert.equal(doc.features[1].spline_end, -4)
  assert.throws(() => removeFeature(doc, 0), /dependent/)
  doc.features[0].width = 32
  near(cad.build(doc.features)!.volume, expectedVolume(32))
  doc.features[0].hidden = true
  assert.equal(cad.build(doc.features), null)
  assert.ok(cad.resolveSketches(doc.features)[1].hidden)
})

test('DXF uses exact cubic controls, joined straight spans, clamped knots and one closed entity', () => {
  const row = cad.resolveSketches([seed, spline])[1]
  const text = drawing(row)
  assert.match(text, /\nSPLINE\n/)
  assert.doesNotMatch(text, /LWPOLYLINE|NaN|Infinity/)
  assert.match(text, /\n70\n9\n71\n3\n72\n17\n73\n13\n74\n0\n/)
  const knots = [...text.matchAll(/\n40\n([^\n]+)/g)].map((m) => Number(m[1]))
  assert.deepEqual(knots, [0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4])
  const controls = [...text.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)\n30\n([^\n]+)/g)].map((m) =>
    m.slice(1).map(Number),
  )
  assert.equal(controls.length, 13)
  assert.deepEqual(controls[0], controls[12])
  assert.deepEqual(controls.slice(0, 4), [
    [-12, -5, 0],
    [-4, -13, 0],
    [4, -9, 0],
    [12, -5, 0],
  ])
  row.path[8].y += 0.01
  assert.throws(() => cad.dxf(row), /geometry/)
})

test('symmetric S bend on the closing edge survives reflection, rotation and a side-plane extrusion', () => {
  const source = { ...seed, angle: 90, x: 10, y: 17, support: 1, z: 3 }
  const edge = { ...spline, guide_edge: 4, spline_start: 5, spline_end: -5 }
  const rows = [source, edge, pad]
  const part = cad.build(rows)!
  near(part.volume, 24 * 10 * 4)
  assert.deepEqual(part.frames.get(1), part.frames.get(0))
  const solved = cad.resolveSketches(rows)[1]
  const line = cad.outline(solved, 0)
  near(line[9], 5)
  near(line[10], 5)
  near(line[15 * 3], 7.5)
  near(line[15 * 3 + 1], 5 + 1.40625)
  assert.match(drawing(solved), /\nSPLINE\n/)
  const mirror = feature({ sketch: true, shape: 4, reference: 1, sketch_op: 2, guide_edge: 2 })
  near(cad.build([source, mirror, { ...edge, reference: 2 }, { ...pad, profile: 3 }])!.volume, 24 * 10 * 4)
})

test('zero, nested, oversized, unavailable and self-crossing spans never reach extrusion', () => {
  for (const patch of [
    { spline_start: 0, spline_end: 0 },
    { spline_end: 10001 },
    { guide_edge: 0 },
    { guide_edge: 5 },
    { reference: 2 },
    { sketch_offset: 1 },
    { arc_height: 1 },
    { nx: 2 },
    { spline_start: 16, spline_end: 16 },
  ])
    assert.throws(() => cad.build([seed, { ...spline, ...patch }, pad]), /Spline/)
  assert.throws(() => cad.build([seed, spline, { ...spline, reference: 2 }]), /spline/i)
  assert.throws(
    () =>
      cad.build([
        seed,
        spline,
        feature({ sketch: true, shape: 4, reference: 2, sketch_op: 1, sketch_offset: 1 }),
      ]),
    /spline/i,
  )
  assert.throws(() => cad.build([seed, { ...spline, sketch_op: 0 }]), /spline/i)
  assert.throws(() => cad.build([seed, { ...spline, sketch_op: 2 }]), /spline/i)
  const crowded = {
    ...seed,
    path: Array.from({ length: 50 }, (_, i) => ({
      x: Math.cos((i * Math.PI) / 25),
      y: Math.sin((i * Math.PI) / 25),
    })),
  }
  assert.throws(() => cad.build([crowded, spline]), /spline/i)
  assert.equal(cad.build([seed]), null)
})

test('contacts strictly between display samples and tangent returns are rejected by the cubic', () => {
  // y=24t(1-t) peaks at 6. At x=12.25 the curve is at 5.9973958 mm
  // and its chord is at 5.9947917 mm, leaving room to test a hidden crossing.
  const notch = {
    ...seed,
    path: [
      { x: 0, y: 0 },
      { x: 24, y: 0 },
      { x: 24, y: 10 },
      { x: 12.26, y: 10 },
      { x: 12.26, y: 5.996 },
      { x: 12.24, y: 5.996 },
      { x: 12.24, y: 10 },
      { x: 0, y: 10 },
    ],
  }
  assert.equal(cad.build([notch]), null)
  const bow = { ...spline, spline_start: 8, spline_end: 8 }
  assert.throws(() => cad.build([notch, bow]), /spline/i)
  assert.throws(() => cad.build([{ ...seed, length: 6 }, bow]), /spline/i)
  assert.ok(cad.build([{ ...seed, length: 6.1 }, bow, pad])!.volume > 0)
})
