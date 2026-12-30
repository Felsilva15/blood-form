import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'
import { startQueries } from '../src/queries.ts'
const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const query = await startQueries(wasm)
const stock = feature({ width: 100, length: 70, depth: 2, x: 6, y: -2, z: 5 })
const convert = feature({ shell_kind: 33, reference: 1, radius: 3, edge_fraction: 0.4 })
const right = feature({ shell_kind: 34, reference: 2, depth: 16, angle: 90 })
const bend = { ...right, shell_kind: 35 }
const left = { ...right, open_face: 1, depth: 13, angle: -60 }
const holes = feature({ cut: true, through: true, shape: 1, width: 6, ny: 2, dy: 24, x: 49, y: -2 })
const near = (x: number, y: number, e = 1e-6) => assert(Math.abs(x - y) < e, x + ' vs ' + y)
const decode = (x: Uint8Array) => new TextDecoder().decode(x)
const dxf = (rows: (typeof stock)[]) => decode(cad.developedDxf(rows))
const ba = 1.9 * Math.PI

test('Recognize and convert a transformed, drilled solid without replacing its geometry or exact bores', () => {
  const source = [stock, holes, feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 25, x: 2, y: 15, z: 3 })]
  const dims = cad.recognizeSheet(source)
  near(dims.blank_width, 100)
  near(dims.blank_length, 70)
  near(dims.thickness, 2)
  near(dims.opening_area, 18 * Math.PI)
  assert.equal(dims.opening_count, 2)
  const rows = [...source, { ...convert, reference: 3 }]
  const initial = cad.build(source)!
  const part = cad.build(rows)!
  assert.deepEqual(part.topology, initial.topology)
  near(part.analytic!.volume, initial.analytic!.volume)
  assert.equal(decode(cad.step(part)).match(/=CYLINDRICAL_SURFACE\(/g)?.length, 2)
  const summary = cad.sheetStock(rows, 3)
  near(summary.blank_volume, initial.analytic!.volume)
  assert.equal(summary.bends.length, 0)
  assert.equal(dxf(rows).match(/\nCIRCLE\n/g)?.length, 2)
  assert.doesNotMatch(dxf(rows), /BEND_/)
  const bent = [...rows, { ...bend, reference: 4 }]
  const r = cad.sheetStock(bent, 4)
  near(r.blank_volume, initial.analytic!.volume)
  // The bend consumes allowance from the web, the straight flange still starts 16 mm from the free edge.
  const local = 5 + 5 + 43 - (50 - 16)
  const a = (25 * Math.PI) / 180
  const probe = {
    x: 6 + 50 - 16 - ba + 4 + 2,
    y: 15 - (14 * Math.cos(a) + local * Math.sin(a)),
    z: 3 + local * Math.cos(a) - 14 * Math.sin(a),
  }
  assert.equal(query.solidPoint(bent, probe).classification, 'outside')
  assert.equal(
    query.solidPoint(bent, { ...probe, y: probe.y + 12 * Math.cos(a), z: probe.z + 12 * Math.sin(a) })
      .classification,
    'inside',
  )
})

test('Edge flanges extend blank material, preserving source web, flat measurements and both stations', () => {
  const rows = [stock, convert, right, left]
  const r = cad.sheetStock(rows, 3)
  const part = cad.build(rows)!
  near(r.web_width, 100)
  near(r.blank_width, 100 + 16 + 13 + (ba * 5) / 3)
  near(r.bends[0].flat_center, 13 + ba / 3)
  near(r.bends[1].flat_center, 13 + (2 * ba) / 3 + 100 + ba / 2)
  near(r.folded_volume, 2 * 70 * (129 + (4 * 5 * Math.PI) / 6))
  assert.equal(part.topology.euler, 2)
  assert.equal(cad.boundary(part).shells.length, 1)
  assert.match(decode(cad.step(part)), /CLOSED_SHELL/)
  near(part.box.max[0], 61)
  near(part.box.max[2], 26)
  const text = dxf(rows)
  assert.match(text, /BEND_DOWN/)
  assert.match(text, /BEND_UP/)
  const csv = decode(cad.bendCsv(rows, 3)).trim().split('\r\n')
  assert.equal(csv.length, 3)
  near(Number(csv[1].split(',')[11]), r.bends[0].flat_center)
  const saved = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.equal(dxf(saved.features), text)
  assert.throws(() => removeFeature(saved, 1), /sheet|flange/i)
  const flat = [...rows, feature({ shell_kind: 31, reference: 2 })]
  const p = cad.build(flat)!
  near(p.volume, r.blank_volume)
  near(p.box.min[0], 6 - 50 - 13 - (2 * ba) / 3)
  near(p.box.max[0], 6 + 50 + 16 + ba)
  assert.equal(dxf(flat), text)
  near(cad.build([...rows, { ...flat.at(-1)!, hidden: true }])!.volume, part.volume)
})

test('Sheet bend uses existing allowance and carries the original holes, slot and windows', () => {
  const source = [
    stock,
    holes,
    feature({ shape: 2, width: 13, length: 4, x: -35, y: 4, angle: 90, through: true, cut: true }),
    feature({ width: 5, length: 9, x: 0, y: 0, angle: 32, cut: true, through: true }),
  ]
  const rows = [
    ...source,
    { ...convert, reference: 4 },
    { ...bend, reference: 5 },
    { ...left, reference: 5, shell_kind: 35 },
  ]
  const p = cad.build(rows)!
  const r = cad.sheetStock(rows, 6)
  near(r.blank_width, 100)
  near(r.web_width, 100 - 16 - 13 - (ba * 5) / 3)
  near(r.opening_area, 22 * Math.PI + 36 + 45)
  assert.equal(r.opening_count, 4)
  assert.equal(p.topology.euler, -6)
  assert.equal(dxf(rows).match(/\nLWPOLYLINE\n/g)?.length, 3)
  assert.equal(dxf(rows).match(/\n42\n-1.0\n/g)?.length, 2)
  const point = { x: 6 + 50 - 16 - ba + 4, y: -14, z: 5 + 5 + 43 - (50 - 16) }
  assert.equal(query.solidPoint(rows, point).classification, 'outside')
  assert.equal(query.solidPoint(rows, { ...point, y: -2 }).classification, 'inside')
  const flat = [...rows, feature({ shell_kind: 31, reference: 5 })]
  near(cad.build(flat)!.volume, cad.build(source)!.volume)
  assert.equal(dxf(rows), dxf(flat))
})

test('Linked conversions follow sketches, axis choice, configurable expressions and suppression', () => {
  const source = [
    feature({ sketch: true, width: 80, length: 60, x: 11, y: -4 }),
    feature({ profile: 1, depth: 2 }),
  ]
  const rows = [
    ...source,
    {
      ...convert,
      open_face: 1,
      reference: 2,
      parameters: 'let span = 15\nradius = 1.5\nedge_fraction = 0.35',
    },
    { ...right, reference: 3, parameters: 'depth = span\nangle = -90' },
  ]
  const r = cad.sheetStock(rows, 3)
  near(r.web_width, 60)
  near(r.blank_width, 75 + 1.1 * Math.PI)
  near(r.blank_length, 80)
  const p = cad.build(rows)!
  near(p.box.min[2], -16.5)
  near(p.box.max[1], -4 + 30 + 3.5)
  near(cad.sheetStock([{ ...source[0], length: 70 }, ...rows.slice(1)], 3).web_width, 70)
  near(cad.build([...rows.slice(0, 3), { ...rows[3], hidden: true }])!.volume, 80 * 60 * 2)
  near(cad.build([...source, { ...rows[2], hidden: true }, rows[3]])!.volume, 80 * 60 * 2)
})

test('Recognition rejects real non-sheet geometry and bend limits reject failed histories atomically', () => {
  for (const source of [
    [feature({ shape: 1, width: 100, depth: 2 })],
    [feature({ width: 10, length: 10, depth: 10 })],
    [{ ...stock, radius: 3 }],
    [stock, feature({ shape: 1, cut: true, reference: 1, depth: 1, width: 5 })],
    [stock, feature({ width: 5, length: 5, z: 7 })],
    [stock, feature({ width: 20, length: 20, x: 120, depth: 2 })],
    [stock, { ...holes, x: 55 }],
    [{ ...stock, bevel: 0.5 }],
  ]) {
    assert.throws(() => cad.recognizeSheet(source))
    assert.throws(() => cad.build([...source, { ...convert, reference: source.length }]))
  }
  for (const invalid of [
    [stock, { ...convert, radius: 0 }],
    [stock, { ...convert, edge_fraction: 0.51 }],
    [stock, convert, right, right],
    [stock, convert, { ...bend, depth: 96 }],
    [stock, convert, { ...right, angle: 0 }],
    [stock, convert, { ...right, angle: 175 }],
    [stock, convert, { ...bend, reference: 1 }],
    [stock, convert, { ...left, angle: 150, depth: 100 }, { ...right, angle: 150, depth: 100 }],
    [stock, { ...holes, x: 6 + 50 - 16 - ba - 3 }, { ...convert, reference: 2 }, { ...bend, reference: 3 }],
    [stock, convert, holes, bend],
  ]) {
    assert.throws(() => cad.build(invalid))
    assert.throws(() => cad.developedDxf(invalid))
  }
})

test('Refold carries new through cuts back onto converted flanges in the original work plane', () => {
  const rows = [
    stock,
    holes,
    { ...convert, reference: 2 },
    { ...bend, reference: 3 },
    { ...left, reference: 3 },
  ]
  const blank = [...rows, feature({ shell_kind: 31, reference: 3 })]
  const cut = feature({ cut: true, through: true, width: 5, length: 7, x: 6 - 50 - 10, angle: 13 })
  const refold = feature({ shell_kind: 32, reference: 6 })
  const edited = [...blank, cut, refold]
  const p = cad.build(edited)!
  assert.equal(p.topology.euler, -4)
  near(p.volume, cad.build(rows)!.volume - 70)
  near(cad.sheetStock(edited, 7).opening_area, 18 * Math.PI + 35)
  assert.equal(dxf(edited).match(/\nLWPOLYLINE\n/g)?.length, 2)
  assert.deepEqual(readProject(JSON.stringify({ ...empty(), features: edited })).features, edited)
  assert.throws(() => cad.build([...blank, { ...cut, x: 6 - 50 }, refold]))
  assert.throws(() => cad.build([...blank, { ...cut, through: false, reference: 6, depth: 1 }, refold]))
  assert.throws(() => cad.build([...blank, { ...cut, x: 49, y: 10 }, refold]))
  assert.throws(() => cad.build([...blank, feature({ transform: 3, factor: 1.2 }), cut, refold]))
})
