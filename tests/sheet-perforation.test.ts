import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const query = await startQueries(wasm)
const channel = feature({
  shell_kind: 22,
  width: 60,
  length: 100,
  depth: 25,
  second: 18,
  angle: 90,
  draft: 90,
  radius: 3,
  thickness: 2,
  edge_fraction: 0.4,
  x: -8,
  y: 17,
  z: 3,
})
const vents = feature({
  shell_kind: 30,
  reference: 1,
  cut: true,
  through: true,
  width: 5,
  dx: 12,
  dy: 10,
  nx: 3,
  ny: 4,
  radius: 6,
  thickness: 2,
  offset_x: 1,
  offset_y: -2,
})
const near = (a: number, b: number, e = 1e-6) => assert(Math.abs(a - b) < e, a + ' vs ' + b)
const decode = (b: Uint8Array) => new TextDecoder().decode(b)
const circles = (rows: (typeof vents)[]) =>
  [
    ...decode(cad.developedDxf(rows)).matchAll(
      /\nCIRCLE\n100\nAcDbEntity\n8\nCUT\n100\nAcDbCircle\n10\n([^\n]+)\n20\n([^\n]+)\n40\n([^\n]+)/g,
    ),
  ].map((m) => m.slice(1).map(Number))

test('staggered punches preserve the channel, both bend lines and the full-depth holes', () => {
  const rows = [channel, vents]
  const p = cad.build(rows)!
  const blank = cad.build([channel])!
  const area = (128 / 2) * 2.5 ** 2 * Math.sin(Math.PI / 64)
  near(blank.volume - p.volume, 12 * 2 * area)
  near(p.area - blank.area, 12 * (2 * 128 * 5 * Math.sin(Math.PI / 128) - 2 * area))
  assert.equal(p.topology.euler, 2 - 24)
  assert.equal(p.topology.shells, 1)
  assert.equal(cad.boundary(p).shells.length, 1)
  assert.match(decode(cad.step(p)), /CLOSED_SHELL/)
  assert.doesNotMatch(decode(cad.dxf(channel)), /CIRCLE/)
  const cuts = circles(rows)
  assert.equal(cuts.length, 12)
  const probes: { x: number; y: number; z: number }[] = []
  for (let i = 0; i < cuts.length; i++) {
    const row = Math.floor(i / 3),
      col = i % 3
    const x = 1 + (col - 1) * 12 + (row % 2 ? 3 : -3)
    const y = -2 + (row - 1.5) * 10
    near(cuts[i][0], 18 + 1.9 * Math.PI + 30 + x)
    near(cuts[i][1], 50 + y)
    near(cuts[i][2], 2.5)
    for (const du of [0, 4]) probes.push({ x: channel.x + x + du, y: channel.y + y, z: channel.z + 1 })
  }
  query
    .solidPoints(rows, probes)
    .forEach((hit, k) => near(hit.signedDistance, k % 2 === 0 ? 2.5 * Math.cos(Math.PI / 128) : -1))
  const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.deepEqual(circles(doc.features), cuts)
  assert.throws(() => removeFeature(doc, 0), /perforation/)
})

test('link to the selected flange or return affects just one wall and follows the neutral bend allowances', () => {
  const one = { ...vents, nx: 1, ny: 2, width: 3, radius: 0, offset_x: 0, offset_y: 0 }
  const base = { ...channel, left_hem: 9, right_hem: 11, right_hem_angle: -90 }
  const right = { ...one, open_face: 1 },
    left = { ...one, open_face: 2 },
    lip = { ...one, open_face: 4 }
  const p = cad.build([base, right])!
  assert.equal(p.topology.euler, -2)
  for (const [x, sign] of [
    [34, 1],
    [-34, -1],
  ]) {
    assert.equal(
      Math.sign(
        query.solidPoint([base, right], { x: base.x + x, y: base.y - 5, z: base.z + 5 + 12.5 })
          .signedDistance,
      ),
      sign,
    )
  }
  const rows = [base, right, left, lip]
  const cuts = circles(rows)
  const arc = 1.9 * Math.PI
  assert.equal(cuts.length, 6)
  near(cuts[0][0], 9 + 2 * arc + 18 + arc + 60 + arc + 12.5)
  near(cuts[2][0], 9 + 2 * arc + 9)
  near(cuts[4][0], 4.5)
  const changed = circles([{ ...base, edge_fraction: 0.5 }, right, left, lip])
  near(changed[0][0] - cuts[0][0], 0.4 * Math.PI)
  near(changed[4][0], cuts[4][0])
  const without = circles([base, { ...right, hidden: true }, left, lip])
  assert.deepEqual(without, cuts.slice(2))
  assert.equal(cad.build([channel, { ...vents, hidden: true }])!.topology.euler, 2)
  assert.throws(() => cad.developedDxf([channel, { ...vents, hidden: true }]))
})

test('net sheet properties and bending schedule resolve the linked pattern before later cuts', () => {
  const blank = { ...channel, parameters: 'let vent = 4' }
  const grid = {
    ...vents,
    parameters:
      'width = vent\nnx = 2\nny = 3\ndx = 10\ndy = 15\nradius = 0\noffset_x = 2\noffset_y = 4\nthickness = 3',
  }
  const rows = [blank, grid]
  const c = circles(rows)
  assert.equal(c.length, 6)
  near(c[2][0], c[0][0])
  near(c[1][0] - c[0][0], 10)
  near(c[2][1], 54)
  near(c[0][2], 2)
  const stock = cad.sheetStock(rows, 0)
  const net = cad.sheetStock(rows, 1)
  assert.deepEqual(stock.bends, net.bends)
  near(stock.blank_area - net.blank_area, 24 * Math.PI)
  near(stock.folded_volume - net.folded_volume, 48 * Math.PI)
  near(stock.blank_volume - net.blank_volume, 48 * Math.PI)
  near(stock.folded_area - net.folded_area, 0)
  const lines = decode(cad.bendCsv(rows, 1)).trim().split('\r\n')
  near(Number(lines[1].split(',').at(-1)), net.folded_volume)
  const more = [...rows, feature({ shape: 1, cut: true, through: true, x: -8, y: 49, width: 4 })]
  assert.equal(circles(more).length, 7)
  assert.equal(cad.build(more)!.topology.euler, -12)
  assert.throws(() =>
    cad.developedDxf([...rows, feature({ shape: 1, cut: true, through: true, x: -11, y: 21, width: 4 })]),
  )
})

test('refuse unsupported sources, touching holes, overrun, repeated walls and missing flanges atomically', () => {
  for (const bad of [
    [{ ...channel, shell_kind: 0 }, vents],
    [channel, { ...vents, reference: 0 }],
    [channel, vents, vents],
    [channel, { ...vents, dx: 5 }],
    [channel, { ...vents, dy: 5 }],
    [channel, { ...vents, open_face: 4 }],
    [channel, { ...vents, width: 0 }],
    [channel, { ...vents, thickness: -0.01 }],
    [channel, { ...vents, offset_x: 10.51 }],
    [channel, { ...vents, offset_y: 30.51 }],
    [channel, { ...vents, ny: 22 }],
    [channel, { ...vents, polar: true }],
    [channel, feature({ transform: 3, factor: 1.2 }), vents],
    [channel, { ...vents, cut: false }],
    [channel, { ...vents, through: false }],
  ]) {
    assert.throws(() => cad.build(bad))
    assert.throws(() => cad.developedDxf(bad))
  }
  assert.equal(circles([channel, { ...vents, offset_x: 10.5, offset_y: 30.5 }]).length, 12)
  assert.throws(() => readProject(JSON.stringify({ ...empty(), features: [feature({}), vents] })))
})

const unfold = feature({ shell_kind: 31, reference: 1 })
test('unfolded stock follows the neutral axis and keeps exact punched STEP profiles through downstream transforms', () => {
  const hem = { ...channel, right_hem: 12, right_hem_angle: -90 }
  const lip = { ...vents, open_face: 3, nx: 1, ny: 2, width: 3, radius: 1 }
  const source = [hem, vents, lip]
  const rows = [...source, unfold]
  const stock = cad.sheetStock(source, 2)
  const p = cad.build(rows)!
  const x0 = hem.x - hem.width / 2 - 18 - 1.9 * Math.PI
  near(p.box.min[0], x0)
  near(p.box.max[0] - x0, stock.blank_width)
  near(p.box.min[2], hem.z)
  near(p.box.max[2], hem.z + hem.thickness)
  near(p.analytic!.volume, stock.blank_volume)
  near(p.analytic!.area, stock.blank_surface_area)
  assert.equal(p.topology.euler, 2 - 28)
  const centers = circles(rows)
  assert.equal(centers.length, 14)
  const probes = centers.map(([x, y]) => ({ x: x + x0, y: y + hem.y - 50, z: 4 }))
  query.solidPoints(rows, probes).forEach((hit, k) => {
    assert(hit.analytic)
    near(hit.signedDistance, centers[k][2])
  })
  const part = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.equal(circles(part.features).length, 14)
  const step = cad.step(p)
  assert.equal(decode(step).match(/=CYLINDRICAL_SURFACE\(/g)?.length, 14)
  const fromStep = cad.build(readProject(cad.importStep(step)).features)!
  near(fromStep.analytic!.volume, p.analytic!.volume)
  near(fromStep.analytic!.area, p.analytic!.area)
  near(
    cad.build([...rows, feature({ transform: 3, factor: 1.5 })])!.analytic!.volume,
    p.analytic!.volume * 1.5 ** 3,
  )
  const back = cad.build([...source, { ...unfold, hidden: true }])!
  near(back.volume, cad.build(source)!.volume)
  assert.equal(back.analytic, null)
  assert.equal(decode(cad.developedDxf(rows)), decode(cad.developedDxf(source)))
  near(cad.sheetStock(rows, 3).blank_volume, stock.blank_volume)
})
test('unfold sheet respects changed bends, rejects unsupported histories and invalidates old analytic data', () => {
  const rows = [channel, unfold]
  const plain = cad.build(rows)!
  assert.equal(plain.topology.euler, 2)
  near(plain.volume, cad.sheetStock(rows, 1).blank_volume)
  const changed = cad.build([{ ...channel, edge_fraction: 0.5 }, unfold])!
  near(changed.volume - plain.volume, 0.2 * Math.PI * channel.length * channel.thickness)
  assert.throws(() => cad.sheetStock([{ ...channel, hidden: true }, feature({}), unfold], 2))
  assert.throws(() => cad.build([...rows, unfold]))
  assert.throws(() => cad.build([channel, feature({ cut: true, through: true, width: 4, shape: 1 }), unfold]))
  assert.throws(() => cad.build([channel, { ...unfold, cut: true }]))
  assert.throws(() => cad.build([feature({}), unfold]))
  const extra = feature({ cut: true, through: true, shape: 1, x: channel.x, y: channel.y + 35, width: 5 })
  const after = cad.build([channel, vents, unfold, extra])!
  assert.equal(after.topology.euler, 2 - 26)
  assert.equal(after.analytic, null)
  assert.throws(() => cad.developedDxf([channel, vents, unfold, extra]))
})
