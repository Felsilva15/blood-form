import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const query = await startQueries(wasm)
const stock = feature({
  shell_kind: 22,
  width: 60,
  length: 100,
  depth: 25,
  second: 18,
  angle: 90,
  draft: 90,
  radius: 3,
  edge_fraction: 0.4,
  thickness: 2,
})
const flat = feature({ shell_kind: 31, reference: 1 })
const bend = feature({ shell_kind: 32, reference: 2 })
const drill = feature({ cut: true, through: true, width: 6, shape: 1, x: 45, ny: 2, dy: 30 })
const decode = (b: Uint8Array) => new TextDecoder().decode(b)
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const allowance = (3.8 * Math.PI) / 2
const circles = (rows: (typeof drill)[]) =>
  [
    ...decode(cad.developedDxf(rows)).matchAll(
      /\nCIRCLE\n100\nAcDbEntity\n8\nCUT\n100\nAcDbCircle\n10\n([^\n]+)\n20\n([^\n]+)\n40\n([^\n]+)/g,
    ),
  ].map((m) => m.slice(1).map(Number))

test('Refold carries a flat hole pattern onto a single flange, preserving stock and history', () => {
  const rows = [stock, flat, drill, bend]
  const p = cad.build(rows)!
  const blank = cad.build([stock])!
  const unfolded = cad.build([stock, flat])!
  const punched = cad.build([stock, flat, drill])!
  near(blank.volume - p.volume, unfolded.volume - punched.volume)
  near(blank.area - p.area, unfolded.area - punched.area)
  assert.equal(p.topology.euler, -2)
  assert.equal(p.analytic, null)
  assert.equal(cad.boundary(p).shells.length, 1)
  assert.match(decode(cad.step(p)), /CLOSED_SHELL/)
  const cs = circles(rows)
  assert.equal(cs.length, 2)
  near(cs[0][0], 18 + allowance + 75)
  near(cs[1][1], 65)
  const z = 5 + 15 - allowance
  const samples = query.solidPoints(rows, [
    { x: 34, y: -15, z },
    { x: -34, y: -15, z },
    { x: 34, y: 15, z },
    { x: 34, y: 0, z },
  ])
  assert.deepEqual(
    samples.map((p) => p.classification),
    ['outside', 'inside', 'outside', 'inside'],
  )
  const net = cad.sheetStock(rows, 3),
    original = cad.sheetStock(rows, 0)
  assert.equal(net.opening_count, 2)
  near(original.blank_volume - net.blank_volume, 36 * Math.PI)
  near(Number(decode(cad.bendCsv(rows, 3)).trim().split('\r\n')[1].split(',').at(-1)), net.folded_volume)
  const project = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.deepEqual(circles(project.features), cs)
  assert.throws(() => removeFeature(project, 1), /refold/)
  near(cad.build([stock, flat, drill, { ...bend, hidden: true }])!.volume, punched.volume)
  near(cad.build([stock, flat, { ...drill, hidden: true }, bend])!.volume, blank.volume)
  assert.equal(circles([stock, flat, { ...drill, width: 4 }, bend])[0][2], 2)
})

test('Refold combines earlier perforations, positioned slots and rectangles on opposing walls', () => {
  const base = { ...stock, x: 4, y: -7, z: 9, right_hem: 20, right_hem_angle: -90 }
  const row = feature({ shell_kind: 30, reference: 1, shape: 0, cut: true, through: true, width: 5, ny: 2 })
  const slot = {
    ...drill,
    shape: 2,
    width: 10,
    length: 4,
    angle: 22,
    x: 4 + 30 + allowance + 25 + allowance + 10,
    ny: 1,
  }
  const rect = { ...drill, shape: 0, x: 4 - 43, y: -7, width: 6, length: 9, angle: -14, ny: 1 }
  const rows = [base, row, flat, slot, rect, { ...bend, reference: 3 }]
  const opened = cad.build(rows.slice(0, -1))!
  const p = cad.build(rows)!
  near(cad.build([base, row])!.volume - p.volume, cad.build([base, row, flat])!.volume - opened.volume)
  assert.equal(p.topology.euler, -6)
  assert.equal(circles(rows).length, 2)
  const dxf = decode(cad.developedDxf(rows))
  assert.equal(dxf.match(/\nLWPOLYLINE\n/g)?.length, 3)
  assert.equal(dxf.match(/\n42\n-1.0\n/g)?.length, 2)
  const report = cad.sheetStock(rows, 5)
  near(report.opening_area, 2 * 6.25 * Math.PI + 54 + 24 + 4 * Math.PI)
})

test('Refold honors a linked flat-face sketch and clears unsupported edge cases', () => {
  const s = feature({ sketch: true, face: 1, reference: 2, x: 41.5, width: 4, shape: 1 })
  const cut = feature({ profile: 3, cut: true, through: true })
  const rows = [stock, flat, s, cut, bend]
  near(circles(rows)[0][0], 18 + allowance + 75)
  near(circles([stock, flat, { ...s, width: 6 }, cut, bend])[0][2], 3)
  for (const bad of [
    [stock, flat, { ...drill, x: 27 }, bend],
    [stock, flat, { ...drill, x: 30 + allowance + 3 }, bend],
    [stock, flat, { ...drill, x: 59 }, bend],
    [stock, flat, { ...drill, x: 33 }, bend],
    [stock, flat, { ...drill, y: 32 }, bend],
    [stock, flat, drill, { ...drill, x: 49 }, bend],
    [stock, flat, { ...drill, through: false, depth: 1, reference: 2 }, bend],
    [stock, flat, drill, { ...bend, reference: 1 }],
    [stock, flat, drill, { ...bend, through: true }],
    [stock, flat, feature({ transform: 3, factor: 2 }), drill, bend],
    [stock, flat, drill, bend, bend],
  ]) {
    assert.throws(() => cad.build(bad))
    assert.throws(() => cad.developedDxf(bad))
  }
})

test('Refold maps polar copies and negative bends in a translated blank with linked dimensions', () => {
  const rail = { ...stock, angle: -75, x: 20, y: 14, z: 5, parameters: 'let bore = 3' }
  const pattern = { ...drill, x: 20, y: 14, parameters: 'width = bore', polar: true, dx: 15, nx: 5, ny: 1 }
  const clearance = { ...drill, x: 66, y: 14, ny: 1, width: 4 }
  const rows = [rail, flat, pattern, clearance, bend]
  const c = circles(rows)
  assert.equal(c.length, 6)
  const cx = 18 + allowance + 30
  for (let i = 0; i < 5; i++) {
    near(c[i][0], cx + 15 * Math.cos((i * 2 * Math.PI) / 5))
    near(c[i][1], 50 + 15 * Math.sin((i * 2 * Math.PI) / 5))
    near(c[i][2], 1.5)
  }
  assert.equal(cad.build(rows)!.topology.euler, -10)
  assert.equal(cad.sheetStock(rows, 4).refolded, true)
  const along = 16 - ((75 * Math.PI) / 180) * 3.8
  const a = (75 * Math.PI) / 180
  const center = {
    x: 50 + 4 * Math.sin(a) + along * Math.cos(a),
    y: 14,
    z: 6 - 4 * (1 - Math.cos(a)) - along * Math.sin(a),
  }
  assert.equal(query.solidPoint(rows, center).classification, 'outside')
  assert.equal(query.solidPoint([rail], center).classification, 'inside')
  const margin = { ...drill, x: 27, ny: 1 }
  assert.throws(() => cad.build([stock, flat, margin, bend]))
  assert.equal(cad.build([stock, flat, { ...margin, x: 26.99 }, bend])!.topology.euler, 0)
})
