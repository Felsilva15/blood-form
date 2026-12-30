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

test('both stamp directions leave material between parallel skins, with a flat crown and four sloping ramps', () => {
  const plain = built([stock])
  const nominal = cad.sheetStock([stock], 0)
  assert.equal(nominal.bead_count, undefined)
  // Ramp plane separation on the x side is a 3-4-5 triangle.
  const x = 2 / 3,
    y = 2 * (Math.sqrt(5) - 2)
  const gain = 3 * (12 * 34 - (12 - 2 * x) * (34 - 2 * y))
  for (const sign of [-1, 1]) {
    const rows = [stock, { ...bead, depth: sign * 3 }]
    const model = built(rows)
    assert.equal(model.topology.euler, 2)
    assert.equal(model.topology.shells, 1)
    near(model.volume - plain.volume, gain)
    near(model.area - plain.area, gain)
    const on = (x: number, y: number, z: number) => query.solidPoint(rows, { x, y, z: sign > 0 ? z : 2 - z })
    assert.equal(on(0, 0, 4).classification, 'inside')
    assert.equal(on(0, 0, 1).classification, 'outside')
    for (const side of [-1, 1]) {
      assert.equal(on(side * 6, 0, 3.5).classification, 'boundary')
      near(on(side * 5.4, 0, 2.7).signedDistance, -1)
      assert.equal(on(side * 4.8, 0, 1.9).classification, 'boundary')
      assert.equal(on(side * 4.74, 0, 1.82).classification, 'outside')
      assert.equal(on(0, side * 17, 3.5).classification, 'boundary')
      assert.equal(on(0, side * (17 - y), 1.5).classification, 'boundary')
    }
    const net = cad.sheetStock(rows, 1)
    assert.equal(net.bead_count, 1)
    assert.equal(net.blank_volume, nominal.blank_volume)
    assert.deepEqual(net.bends, nominal.bends)
    near(net.folded_volume - nominal.folded_volume, gain)
    near(net.folded_area - nominal.folded_area, gain)
    assert.ok(decode(cad.bendCsv(rows, 1)).includes(String(net.folded_volume)))
    assert.match(decode(cad.step(model)), /CLOSED_SHELL/)
    assert.ok(cad.stl(model).byteLength > 84)
  }
})

test('rotated raised and recessed beads keep separate forming layers and real opening cuts', () => {
  const rows = [stock, { ...bead, offset_x: -12, angle: 6 }, { ...bead, depth: -3, offset_x: 12, angle: -6 }]
  const pair = built(rows)
  const one = built([stock, bead])
  near(pair.volume, 2 * one.volume - built([stock]).volume)
  assert.equal(cad.sheetStock(rows, 2).bead_count, 2)
  const text = decode(cad.developedDxf(rows))
  for (const layer of ['FORM_DOWN', 'FORM_UP']) assert.equal(text.split('\n' + layer + '\n').length, 3)
  assert.equal(text.split('\nCUT\n').length, 2)
  const x = 18 + (3.8 * Math.PI) / 2 + 30 - 12
  const angle = Math.PI / 30
  const [first] = [
    ...text.matchAll(/\nFORM_UP\n100\nAcDbPolyline\n90\n4\n70\n1\n10\n([^\n]+)\n20\n([^\n]+)/g),
  ]
  near(Number(first[1]), x - 8 * Math.cos(angle) + 20 * Math.sin(angle))
  near(Number(first[2]), 50 - 8 * Math.sin(angle) - 20 * Math.cos(angle))
  for (const order of [
    [stock, bead, vents],
    [stock, vents, bead],
  ]) {
    const p = built(order)
    assert.equal(p.topology.euler, -6)
    assert.equal(cad.sheetStock(order, 2).opening_count, 4)
    const flat = decode(cad.developedDxf(order))
    assert.equal(flat.split('\nCIRCLE\n').length, 5)
    assert.equal(flat.split('\nFORM_UP\n').length, 3)
    near(p.volume - one.volume, built([stock, vents]).volume - built([stock]).volume)
  }
})

test('unfold removes forming geometry, refold reinstates it and refuses cuts against the stamp', () => {
  const open = feature({ shell_kind: 31, reference: 1 })
  const hole = feature({ cut: true, through: true, width: 4, shape: 1, x: 17 })
  const close = feature({ shell_kind: 32, reference: 3 })
  const flat = [stock, bead, open]
  near(built(flat).volume, cad.sheetStock(flat, 2).blank_volume)
  const bent = [...flat, hole, close]
  const net = cad.sheetStock(bent, 4)
  assert.equal(net.opening_count, 1)
  assert.equal(net.bead_count, 1)
  assert.ok(net.refolded)
  const p = built(bent)
  assert.equal(p.topology.euler, 0)
  assert.equal(query.solidPoint(bent, { x: 0, y: 0, z: 4 }).classification, 'inside')
  assert.equal(query.solidPoint(bent, { x: 17, y: 0, z: 1 }).classification, 'outside')
  const drawing = decode(cad.developedDxf(bent))
  assert.match(drawing, /FORM_UP/)
  assert.match(drawing, /CIRCLE/)
  assert.match(decode(cad.step(p)), /CLOSED_SHELL/)
  for (const x of [0, 12]) {
    const conflict = [...flat, { ...hole, x }, close]
    assert.throws(() => cad.build(conflict))
    assert.throws(() => cad.developedDxf(conflict))
  }
})

test('stock edits, suppression and v1 formulas rebuild each stamp from the linked channel', () => {
  const parameters =
    'width = 18\nlength = 34\ndepth = -5\nradius = 4\nsecond = 5\nangle = 27\noffset_x = 1\noffset_y = 3\nthickness = 2'
  const doc = readProject(JSON.stringify({ ...empty(), features: [stock, { ...bead, parameters }] }))
  assert.throws(() => removeFeature(doc, 0), /bead/)
  const manual = { ...bead, width: 18, length: 34, depth: -5, second: 5, angle: 27, offset_x: 1, offset_y: 3 }
  near(built(doc.features).volume, built([stock, manual]).volume)
  assert.deepEqual(cad.developedDxf(doc.features), cad.developedDxf([stock, manual]))
  const shifted = { ...stock, x: -23, y: 14, z: 7, thickness: 1 }
  const rows = [shifted, doc.features[1]]
  assert.equal(query.solidPoint(rows, { x: -22, y: 17, z: 2.5 }).classification, 'inside')
  assert.equal(query.solidPoint(rows, { x: -22, y: 17, z: 3.5 }).classification, 'outside')
  const suppressed = [stock, { ...bead, hidden: true }]
  near(built(suppressed).volume, built([stock]).volume)
  assert.throws(() => cad.developedDxf(suppressed))
  assert.throws(() =>
    readProject(JSON.stringify({ ...empty(), features: [stock, { ...bead, reference: 0 }] })),
  )
})

test('reject degenerate or conflicting tools including tangency to edges, openings and another stamp', () => {
  for (const bad of [
    { depth: 0 },
    { length: 12 },
    { width: 9 },
    { radius: 0 },
    { second: -1 },
    { angle: 361 },
    { offset_x: 20 },
    { offset_y: 28 },
    { offset_x: 9, angle: 90 },
    { thickness: -1 },
    { reference: 2 },
    { open_face: 1 },
    { through: true },
  ]) {
    assert.throws(() => cad.build([stock, { ...bead, ...bad }]))
  }
  const touching = { ...vents, offset_x: 12, ny: 1 }
  assert.throws(() => cad.build([stock, touching, bead]))
  assert.throws(() => cad.build([stock, bead, touching]))
  assert.throws(() => cad.build([stock, bead, { ...bead, offset_x: 18 }]))
  assert.throws(() => cad.build([feature({}), bead]))
  assert.throws(() => cad.build([stock, bead, { ...bead, offset_x: 18.5, thickness: 4 }]))
  assert.equal(built([stock, bead, { ...bead, offset_x: 19 }]).topology.euler, 2)
})

test('the stamped region must also clear flange and hem overhangs, and the active count is bounded', () => {
  const nearEdge = { ...bead, offset_x: 18 }
  assert.equal(built([stock, nearEdge]).topology.euler, 2)
  for (const wall of [
    { ...stock, angle: 120 },
    { ...stock, angle: -115 },
    { ...stock, right_hem: 14, right_hem_angle: 90 },
  ]) {
    assert.equal(built([wall]).topology.euler, 2)
    assert.throws(() => cad.build([wall, nearEdge]))
  }
  const rows = [
    { ...stock, length: 440 },
    ...Array.from({ length: 9 }, (_, i) => ({ ...bead, offset_y: (i - 4) * 46 })),
  ]
  assert.throws(() => cad.build(rows))
  rows[4].hidden = true
  assert.equal(cad.sheetStock(rows, 9).bead_count, 8)
  assert.equal(built(rows).topology.euler, 2)
})

test('developed through cuts reject crown grazes on either flange skin, but bounded punches stay local', () => {
  const thru = feature({ profile: 3, cut: true, through: true })
  for (const [angle, y] of [
    [90, -1],
    [75, -8],
    [100, 5],
    [-90, 1],
    [-75, 8],
    [-100, -5],
  ]) {
    const sign = Math.sign(angle)
    const formed = { ...bead, angle: 19, depth: 14 * sign }
    for (const face of [11, 12, 13, 14]) {
      const left = face > 12
      const wall = {
        ...stock,
        angle: left ? -90 * sign : angle,
        draft: left ? angle : -90 * sign,
        second: 25,
        x: 21,
        y: -34,
        z: 9,
      }
      const sketch = feature({ sketch: true, reference: 1, face, width: 4, shape: 1, y })
      const rows = [wall, formed, sketch, thru]
      const cut = built(rows)
      // A single Euler handle is insufficient. The bore can also open
      // a shallow groove on the crown while leaving its topology intact.
      assert.equal(cut.topology.euler, 0)
      const removed = built([wall, formed]).volume - cut.volume
      assert.ok(removed > 8 * Math.PI)
      assert.throws(() => cad.developedDxf(rows))
      const clear = [wall, formed, { ...sketch, x: 32 }, thru]
      assert.match(decode(cad.developedDxf(clear)), /CIRCLE/)
      assert.throws(() => cad.developedDxf([...clear.slice(0, 3), { ...thru, depth: 1, through: false }]))
      const local = { ...vents, open_face: left ? 2 : 1, offset_x: y, ny: 1 }
      assert.match(decode(cad.developedDxf([wall, formed, local])), /CIRCLE/)
      assert.match(decode(cad.developedDxf([wall, { ...formed, hidden: true }, sketch, thru])), /CIRCLE/)
    }
  }
})
