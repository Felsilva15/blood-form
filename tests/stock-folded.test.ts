import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { feature, readProject, type DrawingSheet } from '../src/project.ts'
import { startQueries } from '../src/queries.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const query = await startQueries(wasm)
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const source = readProject(text(gallery.read(457, 3)))
const imported = readProject(cad.importStep(gallery.read(457, 1)))
const base = imported.features
const convert = feature({
  shell_kind: 33,
  reference: base.length,
  open_face: 2,
  edge_fraction: 0.32,
  radius: 3,
})
const folded = [...base, convert]
const flat = [...folded, feature({ shell_kind: 31, reference: folded.length })]
const near = (value: number, expected: number) =>
  assert(Math.abs(value - expected) < 1e-6, value + ' vs ' + expected)
const left = (7 * Math.PI) / 12
const right = Math.PI / 3
const neutral = 3.5 + 0.32 * 1.5
const width = 111 + neutral * (left + right)
const stations = [16 + 0.5 * neutral * left, 90 + neutral * (left + 0.5 * right)]

test('The imported profile fits both viewport outline buffers', () => {
  const sketch = base.find((f) => f.sketch)!
  const points = cad.outline(sketch, 0)
  assert.equal(points.length, sketch.path.length * 3)
  assert.deepEqual(cad.outlines(sketch, 0), [points])
})

test('Recognition measures the STEP section independently of the original K-factor and orientation', () => {
  assert.ok(base.every((f) => f.shell_kind !== 22))
  const original = cad.build(source.features)!
  const before = cad.build(base)!
  const facets = 43 * Math.sin(right / 43) + 75 * Math.sin(left / 75)
  near(original.volume, 86 * (1.5 * 111 + ((25 - 12.25) * facets) / 2))
  near(before.volume, original.volume)
  const tilt = feature({ transform: 1, dir_x: 1, dir_y: 2, dir_z: 3, angle: 19 })
  for (const rows of [source.features, base, [...base, tilt]]) {
    const s = cad.recognizeSheet(rows)
    assert(s.recognized && !s.converted)
    near(s.thickness, 1.5)
    near(s.web_width, 74)
    near(s.blank_length, 86)
    near(s.inside_radius, 3.5)
    near(s.outside_radius, 5)
    near(s.k_factor, 0.5)
    near(s.blank_width, 111 + 4.25 * (left + right))
    near(s.folded_volume, 86 * (111 * 1.5 + 6.375 * (left + right)))
    assert.deepEqual(
      s.bends.map((b) => b.side),
      ['Left', 'Right'],
    )
    near(s.bends[0].angle, -105)
    near(s.bends[1].angle, 60)
    near(s.bends[0].flange, 16)
    near(s.bends[1].flange, 21)
  }
  const linked = cad.build(folded)!
  assert.deepEqual(linked.topology, before.topology)
  near(linked.volume, before.volume)
  near(cad.build(flat)!.volume, 86 * width * 1.5)
  near(cad.sheetStock(folded, base.length).inside_radius, 3.5)
  near(cad.sheetStock(folded, base.length).blank_width, width)
  const driven = [...base, { ...convert, parameters: 'edge_fraction = 0.25' }]
  near(cad.sheetStock(driven, base.length).blank_width, 111 + 3.875 * (left + right))
  near(cad.build(driven)!.volume, before.volume)
  assert.throws(() => cad.build([...base, { ...convert, parameters: 'radius = 4' }]))
  const changed = structuredClone(flat)
  changed[base.length - 1].depth = 75
  near(cad.build(changed)!.volume, 75 * width * 1.5)
})

test('Unfold and edit a recovered rail, verify the refolded cut on the inclined wall, then return to the blank', () => {
  const x = 9 + 37 + neutral * right + 10
  const opening = feature({ cut: true, through: true, width: 5, length: 8, x, y: -6 })
  const refold = feature({ shell_kind: 32, reference: flat.length })
  const rows = [...flat, opening, refold]
  const saved = readProject(JSON.stringify({ ...imported, features: rows }))
  assert.deepEqual(saved.features, rows)
  const rail = cad.build(saved.features)!
  assert.equal(rail.topology.euler, 0)
  near(rail.volume, cad.build(base)!.volume - 60)
  const mid = (d: number) => ({
    x: 46 + 4.25 * Math.sin(right) + d * Math.cos(right),
    y: -6,
    z: 9 - 4.25 * Math.cos(right) + d * Math.sin(right),
  })
  assert.equal(query.solidPoint(folded, mid(10)).classification, 'inside')
  assert.equal(query.solidPoint(rows, mid(10)).classification, 'outside')
  assert.equal(query.solidPoint(rows, mid(13)).classification, 'inside')
  const s = cad.sheetStock(rows, rows.length - 1)
  assert.equal(s.opening_count, 1)
  near(s.opening_area, 40)
  near(s.blank_volume, (86 * width - 40) * 1.5)
  const csv = text(cad.bendCsv(rows, rows.length - 1))
    .trim()
    .split('\r\n')
  assert.equal(csv.length, 3)
  for (const [i, line] of csv.slice(1).entries()) {
    const columns = line.split(',')
    near(+columns[1], i === 0 ? -105 : 60)
    near(+columns[2], i === 0 ? 16 : 21)
    near(+columns[3], 3.5)
    near(+columns[9], neutral * (i === 0 ? left : right))
    near(+columns[11], stations[i])
    near(+columns[19], 1.5)
  }
  const dxf = text(cad.developedDxf(rows))
  const marks = [
    ...dxf.matchAll(
      /\n8\nBEND_(UP|DOWN)\n100\nAcDbLine\n10\n([^\n]+)\n20\n0\n30\n0\n11\n([^\n]+)\n21\n([^\n]+)/g,
    ),
  ]
  assert.deepEqual(
    marks.map((m) => m[1]),
    ['DOWN', 'UP'],
  )
  for (const [i, m] of marks.entries()) {
    near(+m[2], stations[i])
    near(+m[3], stations[i])
    near(+m[4], 86)
  }
  const corners = [
    ...dxf
      .split('LWPOLYLINE')
      .at(-1)!
      .matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g),
  ]
  assert.equal(corners.length, 4)
  near(Math.min(...corners.map((c) => +c[1])), width - 13.5)
  near(Math.max(...corners.map((c) => +c[2])), 47)
  const sheet: DrawingSheet = {
    name: 'Rail',
    revision: '01',
    paper: 'A4',
    scale: 0.5,
    assembly: false,
    dimensions: false,
    hidden: true,
  }
  const svg = text(cad.drawingPlot(saved, false, { sheets: [sheet], layout: 'flat' }, 'svg'))
  assert.match(svg, /data-layer="BEND_TABLE"/)
  const lines = [
    ...svg.matchAll(/<line data-layer="BEND_(UP|DOWN)" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g),
  ]
  assert.deepEqual(
    lines.map((m) => m[1]),
    ['DOWN', 'UP'],
  )
  near(+lines[1][2] - +lines[0][2], 0.5 * (stations[1] - stations[0]))
  for (const mark of lines) near(+mark[3] - +mark[5], 43)
  const returned = [...flat, opening, { ...refold, hidden: true }]
  near(cad.build(returned)!.volume, (86 * width - 40) * 1.5)
  assert.equal(query.solidPoint(returned, { x, y: -6, z: 4.75 }).classification, 'outside')
  assert.throws(() => cad.build([...flat, { ...opening, x: 46 }, refold]))
})

test('Reject a distorted STEP bend and incompatible conversions without substituting a nominal channel', () => {
  const changed = structuredClone(base)
  const sketch = changed.find((f) => f.sketch)!
  sketch.path[40].x += 0.0002
  assert.equal(cad.build(changed)!.topology.euler, 2)
  assert.throws(() => cad.recognizeSheet(changed))
  for (const rows of [
    [...changed, convert],
    [...base, { ...convert, open_face: 0 }],
    [feature({ width: 80, length: 70, depth: 2 }), { ...convert, reference: 1 }],
    [...folded, feature({ shell_kind: 34, reference: folded.length, depth: 15, angle: 90 })],
    [...base, { ...convert, edge_fraction: 0.55 }],
  ]) {
    assert.throws(() => cad.build(rows))
    assert.throws(() => cad.developedDxf(rows))
  }
  assert.throws(() =>
    readProject(JSON.stringify({ ...imported, features: [...base, { ...convert, open_face: 3 }] })),
  )
})

test('Changing the STEP sketch seam cannot flip a bend on equal-length legs', () => {
  const rail = feature({
    shell_kind: 22,
    width: 20,
    length: 65,
    depth: 20,
    radius: 2,
    thickness: 1.5,
    angle: 90,
  })
  const source = readProject(cad.importStep(cad.step(cad.build([rail])!))).features
  const sketch = source.find((f) => f.sketch)!
  const points = sketch.path
  for (const start of [0, Math.floor(points.length / 2)]) {
    sketch.path = [...points.slice(start), ...points.slice(0, start)]
    const report = cad.recognizeSheet(source)
    near(report.bends[0].angle, 90)
    near(report.bends[0].mid_x, 10 + 2.75 / Math.SQRT2)
    near(report.bends[0].mid_z, 3.5 - 2.75 / Math.SQRT2)
  }
})

test('A tangential straight at the modeled minimum survives development', () => {
  const rail = feature({
    shell_kind: 22,
    width: 30,
    length: 65,
    depth: 0.01,
    radius: 2,
    thickness: 1.5,
    angle: 45,
  })
  const report = cad.recognizeSheet([rail])
  near(report.bends[0].flange, 0.01)
  near(report.blank_width, 30.01 + (2.75 * Math.PI) / 4)
})
