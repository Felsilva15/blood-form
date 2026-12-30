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
const bead = feature({
  name: 'Crown',
  shell_kind: 48,
  reference: 1,
  width: 16,
  length: 40,
  depth: 3,
  radius: 4,
  second: 6,
  thickness: 2,
})
const vents = feature({
  shell_kind: 30,
  reference: 1,
  width: 4,
  cut: true,
  through: true,
  dy: 17,
  ny: 4,
  offset_x: 20,
  thickness: 2,
})
const built = (rows: (typeof stock)[]) => {
  const part = cad.build(rows)
  assert.ok(part)
  return part
}
const decode = (b: Uint8Array) => new TextDecoder().decode(b)
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

const tab = feature({
  name: 'Ears',
  shell_kind: 49,
  reference: 1,
  width: 12,
  length: 14,
  nx: 2,
  dx: 22,
  bevel: 2,
  radius: 2,
})
const ear = { ...tab, width: 9, nx: 1, radius: 1.5, bevel: 1.5 }
const unfold = feature({ shell_kind: 31, reference: 1 })
const refold = feature({ shell_kind: 32, reference: 3 })
const punch = feature({ shape: 1, width: 2, through: true, cut: true })
const disk = (r: number) => 64 * Math.sin(Math.PI / 64) * r * r

test('tab shoulders merge at gauge, with clipped tips and exact stock measures independent of tessellation', () => {
  const plain = built([stock])
  const net = cad.sheetStock([stock], 0)
  assert.equal(net.tab_count, undefined)
  for (const sign of [-1, 1]) {
    const rows = [stock, { ...tab, length: 14 * sign }]
    const p = built(rows)
    const plan = 12 * 14 - 4
    near(p.volume - plain.volume, 4 * (plan - disk(2)))
    const rim = 2 * (14 + 2 * (Math.SQRT2 - 2))
    near(p.area - plain.area, 4 * (plan - disk(2) + rim + 512 * Math.sin(Math.PI / 128)))
    assert.equal(p.topology.euler, -2)
    assert.equal(p.topology.shells, 1)
    const on = (x: number, y: number) => query.solidPoint(rows, { x, y: y * sign, z: 1 }).classification
    assert.equal(on(11, 57), 'outside')
    assert.equal(on(15, 57), 'inside')
    assert.equal(on(16.8, 63.8), 'outside')
    assert.equal(on(11, 50), 'inside')
    const report = cad.sheetStock(rows, 1)
    assert.equal(report.tab_count, 2)
    assert.equal(report.opening_count, 2)
    assert.deepEqual(report.bends, net.bends)
    assert.equal(report.blank_length, 114)
    const gain = plan - 4 * Math.PI
    near(report.blank_area - net.blank_area, 2 * gain)
    near(report.blank_volume - net.blank_volume, 4 * gain)
    near(report.folded_volume - net.folded_volume, 4 * gain)
    near(report.folded_area - net.folded_area, 4 * (gain + rim + 4 * Math.PI))
    near(report.blank_surface_area - net.blank_surface_area, 4 * (gain + rim + 4 * Math.PI))
    assert.match(decode(cad.step(p)), /CLOSED_SHELL/)
    assert.ok(cad.stl(p).length > 84)
    assert.ok(decode(cad.bendCsv(rows, 1)).includes(String(report.folded_volume)))
  }
})

test('both stock ends on all five angled walls survive unfolding and refolding without stale analytic geometry', () => {
  const rail = {
    ...stock,
    angle: 74,
    draft: -83,
    right_hem: 15,
    left_hem: 12,
    right_hem_angle: 133,
    left_hem_angle: -155,
    x: -8,
    y: 17,
    z: 3,
  }
  const folded = built([rail])
  const flat = cad.sheetStock([rail], 0)
  const gain = 2 * (9 * 14 - 1.5 ** 2 - disk(1.5))
  for (const open_face of [0, 1, 2, 3, 4])
    for (const sign of [-1, 1]) {
      const rows = [rail, { ...ear, open_face, length: sign * 14 }]
      near(built(rows).volume - folded.volume, gain)
      const blank = built([...rows, unfold])
      near(blank.volume - flat.blank_volume, gain)
      assert.equal(blank.analytic, null)
      assert.deepEqual(cad.developedDxf([...rows, unfold]), cad.developedDxf(rows))
      const back = [...rows, unfold, { ...punch, x: 9, y: 17 }, refold]
      const body = built(back)
      near(body.volume - folded.volume, gain - 2 * disk(1))
      assert.equal(body.topology.euler, -2)
      const report = cad.sheetStock(back, 4)
      assert.equal(report.opening_count, 2)
      near(report.blank_area - flat.blank_area, 9 * 14 - 1.5 ** 2 - 3.25 * Math.PI)
    }
})

test('flat punch transfers to the tab, with independent shoulder, chamfer and integral hole keep-outs', () => {
  for (const sign of [1, -1]) {
    const right = { ...ear, open_face: 1, length: sign * 14 }
    const x = 30 + 1.9 * Math.PI + 12.5
    const rows = [stock, right, unfold, { ...punch, x, y: sign * 61 }, refold]
    const solid = built(rows)
    assert.equal(solid.topology.euler, -2)
    near(built([stock, right]).volume - solid.volume, 2 * disk(1))
    assert.equal(cad.sheetStock(rows, 4).opening_count, 2)
    assert.equal(decode(cad.developedDxf(rows)).split('\nCIRCLE\n').length, 3)
  }
  const bad = [
    { x: 11, y: 50 },
    { x: 11, y: 60 },
    { x: 15.5, y: 62.5 },
  ]
  for (const position of bad) {
    const rows = [stock, tab, unfold, { ...punch, ...position }, refold]
    assert.throws(() => cad.build(rows))
    assert.throws(() => cad.developedDxf(rows))
  }
})

test('development emits one closed perimeter with shifted bends, forming marks and circular holes', () => {
  const lower = { ...tab, length: -14 }
  const text = decode(cad.developedDxf([stock, lower]))
  assert.equal(text.split('\nLWPOLYLINE\n').length, 2)
  assert.ok(text.includes('90\n16\n70\n1'))
  const holes = Array.from(text.matchAll(/AcDbCircle\n10\n([^\n]+)\n20\n([^\n]+)\n40\n([^\n]+)/g))
  assert.equal(holes.length, 2)
  holes.forEach((m, i) => {
    near(Number(m[1]), 18 + 1.9 * Math.PI + 30 - 11 + i * 22)
    near(Number(m[2]), 7)
    near(Number(m[3]), 2)
  })
  assert.equal(text.split('\n20\n14.0\n30\n0\n11\n').length, 3)
  assert.equal(text.split('\n21\n114.0\n31\n0\n').length, 3)
  const rows = [stock, lower, bead, vents]
  const net = cad.sheetStock(rows, 3)
  assert.equal(net.bead_count, 1)
  assert.equal(net.opening_count, 6)
  const flat = decode(cad.developedDxf(rows))
  assert.equal(flat, decode(cad.developedDxf([stock, bead, vents, lower])))
  assert.equal(flat.split('\nCIRCLE\n').length, 7)
  assert.match(flat, /FORM_UP\n100\nAcDbPolyline\n90\n4\n70\n1\n10\n[^\n]+\n20\n44.0/)
})

test('linked dimensions, suppression, duplicate conflicts, stock edits and v1 round trip', () => {
  const parameters = 'width = 14\nlength = -20\nradius = 3\nbevel = 1\nnx = 3\ndx = 18\noffset_x = 2'
  const doc = readProject(JSON.stringify({ ...empty(), features: [stock, { ...tab, parameters }] }))
  assert.deepEqual(readProject(JSON.stringify(doc)), doc)
  assert.throws(() => removeFeature(doc, 0))
  const manual = { ...tab, width: 14, length: -20, radius: 3, bevel: 1, nx: 3, dx: 18, offset_x: 2 }
  near(built(doc.features).volume, built([stock, manual]).volume)
  assert.deepEqual(cad.developedDxf(doc.features), cad.developedDxf([stock, manual]))
  const rows = [stock, tab, { ...tab, hidden: true }]
  near(built(rows).volume, built([stock, tab]).volume)
  assert.equal(cad.sheetStock(rows, 1).tab_count, 2)
  assert.deepEqual(cad.developedDxf(rows), cad.developedDxf([stock, tab]))
  assert.throws(() => cad.build([stock, tab, tab]))
  assert.throws(() => cad.build([{ ...stock, width: 34 }, tab]))
  assert.equal(cad.sheetStock([stock, tab, { ...tab, length: -9 }], 2).blank_length, 123)
  const dense = [
    { ...stock, width: 350 },
    { ...tab, nx: 16, dx: 18 },
  ]
  assert.equal(built(dense).topology.euler, -30)
  assert.throws(() => cad.build([...dense, { ...ear, length: -14 }]))
  const post = [
    stock,
    tab,
    feature({ sketch: true, reference: 2, face: 1, shape: 1, width: 1, x: 4 }),
    feature({ profile: 3, depth: 4 }),
  ]
  near(built(post).volume - built([stock, tab]).volume, 4 * disk(0.5))
  for (const edit of [
    { open_face: 3 },
    { dx: 12 },
    { width: 0 },
    { length: 0 },
    { radius: 6 },
    { offset_x: 13 },
    { bevel: 6 },
    { nx: 17 },
    { reference: 0 },
    { cut: true },
    { ny: 2 },
    { through: true },
    { width: 10, length: 10, bevel: 4.9, radius: 4 },
  ]) {
    const invalid = [stock, { ...tab, ...edit }]
    assert.throws(() => cad.build(invalid), JSON.stringify(edit))
    assert.throws(() => cad.sheetStock(invalid, 1))
    assert.throws(() => cad.developedDxf(invalid))
  }
})

test('a punched flange keeps distinct triangle fans near the modeling bounds', () => {
  const rows = [{ ...stock, x: 9811, y: -9670, z: 9704 }, tab, { ...ear, open_face: 1 }]
  const body = built(rows)
  assert.equal(body.topology.euler, -4)
  assert.equal(cad.stl(body).length, 84 + (50 * body.mesh.triVerts.length) / 3)
  assert.match(decode(cad.step(body)), /CLOSED_SHELL/)
})

test('patterned rectangular and slotted punches transfer to both tabs at angle', () => {
  for (const sign of [-1, 1]) {
    const ears = { ...tab, radius: 0, length: sign * 14 }
    for (const shape of [0, 2]) {
      const cut = { ...punch, shape, width: 6, length: 2, angle: 40, nx: 2, dx: 22, y: sign * 57 }
      const rows = [stock, ears, unfold, cut, refold]
      const p = built(rows)
      assert.equal(p.topology.euler, -2)
      const report = cad.sheetStock(rows, 4)
      near(report.opening_area, 2 * (shape === 0 ? 12 : 8 + Math.PI))
      near(built([stock, ears]).volume - p.volume, 4 * (shape === 0 ? 12 : 8 + disk(1)))
      const dxf = decode(cad.developedDxf(rows))
      assert.equal(dxf.split('\nLWPOLYLINE\n').length, 4)
      assert.equal(dxf.split('\n42\n-1.0\n').length, shape === 0 ? 1 : 5)
    }
  }
})
