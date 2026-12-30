import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const folded = feature({
  shell_kind: 22,
  width: 60,
  length: 100,
  depth: 25,
  angle: 90,
  second: 18,
  draft: -90,
  radius: 3,
  thickness: 2,
  edge_fraction: 0.4,
})
const thru = feature({ cut: true, through: true })
const hole = { ...thru, shape: 1, width: 6 }
const flat = (rows: Feature[]) => new TextDecoder().decode(cad.developedDxf(rows))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
const allowance = (Math.PI / 2) * 3.8

function circles(text: string) {
  return [
    ...text.matchAll(
      /\nCIRCLE\n100\nAcDbEntity\n8\nCUT\n100\nAcDbCircle\n10\n([^\n]+)\n20\n([^\n]+)\n40\n([^\n]+)/g,
    ),
  ].map((row) => row.slice(1).map(Number))
}

test('developed DXF places a world hole on the translated web and maps both flange sketch frames through their bends', () => {
  const part = { ...folded, x: 7, y: -2, z: 3 }
  const right = feature({ sketch: true, shape: 1, width: 4, reference: 1, face: 11, x: 12, y: 3 })
  const left = feature({ sketch: true, shape: 1, width: 6, reference: 1, face: 13, x: -9, y: -2 })
  const rows = [
    part,
    { ...hole, x: 17, y: 3, reference: 1 },
    right,
    { ...thru, profile: 3 },
    left,
    { ...thru, profile: 5 },
  ]
  const body = cad.build(rows)!
  assert.equal(body.topology.euler, -4)
  const text = flat(rows)
  const cuts = circles(text)
  assert.equal(cuts.length, 3)
  const expected = [
    [18 + allowance + 40, 55, 3],
    [18 + 2 * allowance + 60 + 12.5 + 3, 38, 2],
    [9 - 2, 59, 3],
  ]
  cuts.forEach((c, i) => c.forEach((v, j) => near(v, expected[i][j])))
  assert.equal(new TextDecoder().decode(cad.dxf(part)).includes('CIRCLE'), false)
})

test('developed DXF rejects a through bore that penetrates two parallel flanges', () => {
  const rows = [
    { ...folded, draft: 90 },
    feature({ sketch: true, reference: 1, face: 11, width: 4, shape: 1 }),
    { ...thru, profile: 2 },
  ]
  assert.equal(cad.build(rows)!.topology.euler, -2)
  assert.throws(() => flat(rows))
})

function outlines(text: string) {
  return text
    .split('0\nLWPOLYLINE\n')
    .slice(1)
    .map((chunk) => {
      const line = chunk.split('0\nLINE\n')[0].split('0\nCIRCLE\n')[0]
      assert.match(line, /8\nCUT\n100\nAcDbPolyline\n90\n4\n70\n1\n/)
      return [...line.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)(?:\n42\n([^\n]+))?/g)].map((row) => [
        Number(row[1]),
        Number(row[2]),
        Number(row[3] ?? 0),
      ])
    })
}

test('rotated slots preserve both semicircles, inner contour winding and tangent positions on either skin', () => {
  const placed = { ...folded, angle: 67, draft: -77, x: 34, z: 10, y: -12 }
  for (const face of [11, 12, 13, 14]) {
    const slot = feature({
      sketch: true,
      reference: 1,
      face,
      width: 14,
      length: 4,
      shape: 2,
      angle: 30,
      x: 11,
      y: 1,
    })
    const rows = [placed, slot, { ...thru, profile: 2 }]
    const loops = outlines(flat(rows))
    assert.equal(loops.length, 2)
    const verts = loops[1]
    assert.deepEqual(
      verts.map((p) => p[2]),
      [-1, 0, -1, 0],
    )
    const x = verts.reduce((s, p) => s + p[0], 0) / 4
    const y = verts.reduce((s, p) => s + p[1], 0) / 4
    const right = face < 13
    near(x, right ? 18 + 60 + (((67 + 77) * Math.PI) / 180) * 3.8 + 12.5 + 1 : 9 + 1)
    near(y, 50 + (face % 2 === 1 ? -11 : 11))
    near(Math.hypot(verts[0][0] - verts[1][0], verts[0][1] - verts[1][1]), 4)
    near(verts[2][0] - verts[1][0], 5)
    near(verts[2][1] - verts[1][1], (face % 2 === 1 ? -1 : 1) * 5 * Math.sqrt(3))
  }
})

test('web rectangles follow equal sides, K-factor expressions and the plane of an underside sketch', () => {
  const rect = feature({
    sketch: true,
    reference: 1,
    face: 2,
    width: 6,
    length: 3,
    x: 12,
    y: 8,
    equal: true,
    angle: 30,
  })
  const source = { ...folded, parameters: 'let k = 0.35\nedge_fraction=k\nwidth=80' }
  const loops = outlines(flat([source, rect, { ...thru, profile: 2 }]))
  const vertices = loops[1]
  assert.equal(vertices.length, 4)
  near(vertices.reduce((s, p) => s + p[0], 0) / 4, 18 + (3.7 * Math.PI) / 2 + 40 - 12)
  near(vertices.reduce((s, p) => s + p[1], 0) / 4, 50 + 8)
  for (let i = 0; i < 4; i++) {
    const [x, y, bulge] = vertices[i]
    const next = vertices[(i + 1) % 4]
    near(Math.hypot(x - next[0], y - next[1]), 6)
    assert.equal(bulge, 0)
  }
})

test('nominal circles and slot ends enforce separation even between tessellation vertices', () => {
  const tilt = Math.PI / 128
  const second = (d: number) => ({ ...hole, x: d * Math.cos(tilt), y: d * Math.sin(tilt) })
  assert.equal(circles(flat([folded, hole, second(6.01)])).length, 2)
  for (const d of [6, 5.9999, 4]) assert.throws(() => flat([folded, hole, second(d)]))
  const slot = { ...thru, shape: 2, width: 18, length: 6 }
  assert.equal(outlines(flat([folded, slot, { ...slot, x: 16, y: 5 }])).length, 3)
  assert.throws(() => flat([folded, slot, { ...slot, x: 16, y: 4 }]))
})

test('a web hole under a return and a flange hole on a bend are refused, but a clear opposite arm stays usable', () => {
  const returnArm = { ...folded, angle: 135 }
  const blocked = [returnArm, { ...hole, x: 21 }]
  assert.throws(() => flat(blocked))
  assert.equal(circles(flat([returnArm, { ...hole, x: -15 }])).length, 1)
  for (const y of [-10, 10]) {
    const profile = feature({ shape: 1, sketch: true, width: 6, face: 11, reference: 1, y })
    assert.throws(() => flat([folded, profile, { ...thru, profile: 2 }]))
  }
  const high = feature({ shape: 1, sketch: true, width: 2, face: 11, reference: 1, y: 9 })
  assert.equal(circles(flat([{ ...folded, draft: 90 }, high, { ...thru, profile: 2 }])).length, 1)
})

test('unguarded edges, inactive or unsupported features never produce a partial cut file', () => {
  for (const bad of [
    { x: 27 },
    { y: -47 },
    { x: -29 },
    { y: 55 },
    { x: 100 },
    { cut: false, through: false },
    { through: false },
    { shape: 3 },
    { polar: true },
    { nx: 2, dx: 0 },
    { datum: 1 },
    { transform: 1 },
    { hidden: true },
    { bevel: 1 },
    { sketch_op: 1 },
    { profile: 12 },
    { reference: 3 },
    { shell_kind: 22 },
    { support: 1 },
    { radius: 1 },
    { z: 1 },
  ])
    assert.throws(() => flat([folded, hole, { ...hole, ...bad }]), JSON.stringify(bad))
  assert.throws(() => flat([]))
  assert.throws(() => flat([folded]))
  assert.throws(() => flat([feature({}), hole]))
  assert.throws(() => flat([{ ...folded, hidden: true }, hole]))
})

test('developed grids follow translated stock and parameter edits to the patterned holes', () => {
  const grid = { ...hole, nx: 3, ny: 2, dx: 15, dy: 20, x: 11, y: 3, parameters: 'width=bore' }
  for (const bore of [4, 8]) {
    const rows = [{ ...folded, x: 7, y: -2, z: 3, parameters: 'let bore = ' + bore }, grid]
    assert.equal(cad.build(rows)!.topology.euler, -10)
    const cuts = circles(flat(rows))
    assert.equal(cuts.length, 6)
    cuts.forEach(([x, y, r], i) => {
      near(x, 18 + allowance + 30 + 4 + ((i % 3) - 1) * 15)
      near(y, 55 + (Math.floor(i / 3) - 0.5) * 20)
      near(r, bore / 2)
    })
  }
})

test('polar slots rotate about the pattern center on the web and either flange skin', () => {
  const ring = { nx: 4, polar: true, dx: 5 }
  const profile = { shape: 2, width: 4, length: 2, angle: 25, x: 3 }
  for (const face of [0, 11, 12, 13, 14]) {
    const seed = feature({ ...profile, sketch: true, reference: 1, face })
    const cut = { ...thru, profile: 2, ...ring }
    const rows = face ? [folded, seed, cut] : [folded, { ...thru, ...profile, ...ring }]
    assert.equal(cad.build(rows)!.topology.euler, -6)
    const drawing = flat(rows)
    if (face) {
      const pattern = feature({ sketch: true, sketch_op: 4, reference: 2, ...ring })
      assert.equal(flat([folded, seed, pattern, { ...thru, profile: 3 }]), drawing)
    }
    const slots = outlines(drawing).slice(1)
    assert.equal(slots.length, 4)
    slots.forEach((p, i) => {
      const t = (i * Math.PI) / 2
      const a = t + (25 * Math.PI) / 180
      const u = 3 + 5 * Math.cos(t)
      const v = 5 * Math.sin(t)
      const side = face % 2 ? -1 : 1
      const flange = face < 13 ? 18 + 2 * allowance + 60 + 12.5 : 9
      near(p.reduce((s, q) => s + q[0], 0) / 4, face ? flange + v : 18 + allowance + 30 + u)
      near(p.reduce((s, q) => s + q[1], 0) / 4, 50 + (face ? side * u : v))
      near(p[2][0] - p[1][0], 2 * (face ? Math.sin(a) : Math.cos(a)))
      near(p[2][1] - p[1][1], 2 * (face ? side * Math.cos(a) : Math.sin(a)))
      assert.deepEqual(
        p.map((q) => q[2]),
        [-1, 0, -1, 0],
      )
    })
  }
})

test('one invalid station rejects the entire developed DXF', () => {
  const grid = { ...hole, nx: 2, dx: 12 }
  for (const bad of [
    { dx: 6 },
    { dx: 5.9 },
    { x: 21 },
    { x: 24 },
    { polar: true, dx: 3 },
    { pattern_guide: 1 },
  ])
    assert.throws(() => flat([folded, { ...grid, ...bad }]), JSON.stringify(bad))
  const mirrored = [folded, grid, feature({ transform: 2, dir_x: 1, dir_z: 0 })]
  assert.equal(cad.build(mirrored)!.topology.euler, -2)
  assert.throws(() => flat(mirrored))
  assert.throws(() => flat([folded, grid, { ...hole, x: 11 }]))
  const seed = feature({ sketch: true, shape: 1, width: 2, reference: 1, face: 11, y: 6 })
  const row = { ...thru, profile: 2, ny: 2, dy: 6 }
  const upright = { ...folded, draft: 90 }
  assert.equal(cad.build([upright, seed, row])!.topology.euler, -4)
  assert.throws(() => flat([upright, seed, row]))
  assert.equal(circles(flat([folded, seed, row])).length, 2)
  const repeat = feature({ sketch: true, sketch_op: 4, reference: 2, nx: 2, dx: 5 })
  assert.throws(() => flat([folded, seed, repeat, { ...row, profile: 3 }]))
})
