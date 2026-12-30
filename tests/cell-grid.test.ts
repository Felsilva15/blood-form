import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ name: 'Block', width: 90, length: 74, depth: 44 })
const grid = feature({
  name: 'Cell Grid',
  shell_kind: 38,
  reference: 1,
  face: 1,
  cut: true,
  through: true,
  width: 6,
  thickness: 1.5,
  radius: 1.6,
  nx: 3,
  ny: 3,
  depth: 3,
})
const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' differs from ' + b)
const decode = (fs: Feature[]) => readProject(JSON.stringify({ ...empty(), features: fs }))
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const section = { axis: 2, percent: 50 }
const volume = 90 * 74 * 44
const surface = 2 * (90 * 74 + 90 * 44 + 74 * 44)
const cells = [
  { name: 'Honeycomb', sides: 6, area: 18 * Math.sqrt(3), perimeter: 12 * Math.sqrt(3) },
  { name: 'Square', sides: 4, area: 36, perimeter: 24 },
  { name: 'Triangle', sides: 3, area: 27 * Math.sqrt(3), perimeter: 18 * Math.sqrt(3) },
]
for (const [open_face, cell] of cells.entries()) {
  test(cell.name + ' follows a picked face through stock or to a blind floor on all six sides', () => {
    for (const [face, thickness] of [
      [1, 44],
      [2, 44],
      [11, 74],
      [12, 90],
      [13, 74],
      [14, 90],
    ]) {
      for (const through of [true, false]) {
        const f = { ...grid, open_face, face, through, angle: 17, offset_x: 1.7, offset_y: -1 }
        const doc = decode([block, f])
        const p = cad.build(doc.features)!
        const depth = through ? thickness : f.depth
        near(p.volume, volume - 9 * cell.area * depth)
        near(p.area, surface + 9 * (cell.perimeter * depth - (through ? 2 * cell.area : 0)))
        assert.equal(p.topology.euler, through ? -16 : 2)
        assert.equal(p.topology.shells, 1)
        assert.ok(p.mesh.source.includes(1))
        const floors = [...p.frames.values()].filter(
          (r) => r.face?.owner === 1 && (r.face.code % 1000) % 15 === 1,
        )
        assert.equal(floors.length, through ? 0 : 9)
        if (face === 1 || face === 11) {
          const data = cad.step(p)
          assert.match(text(data), /CLOSED_SHELL/)
          const back = cad.build(readProject(cad.importStep(data)).features)!
          near(back.volume, p.volume)
          near(back.area, p.area)
          assert.equal(back.topology.euler, p.topology.euler)
        }
      }
    }
  })
  test(
    cell.name + ' has one closed outline per cell, constant normal web thickness and a linked clearance',
    () => {
      const rows = [block, { ...grid, open_face, angle: -23, nx: 4, ny: 3 }]
      const cut = cad.sectionCurves(rows, section)
      const holes = cut.loops.filter((loop) => loop.signed_area < 0)
      assert.equal(holes.length, 12)
      near(cut.area, 90 * 74 - 12 * cell.area)
      for (const ring of holes) {
        assert.equal(ring.points.length, cell.sides)
        near(-ring.signed_area, cell.area)
        near(ring.perimeter, cell.perimeter)
      }
      const centers = holes.map(({ points }) => ({
        x: points.reduce((a, b) => a + b.x, 0) / cell.sides,
        y: points.reduce((a, b) => a + b.y, 0) / cell.sides,
      }))
      const pitch = centers.flatMap((a, i) =>
        centers.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)),
      )
      near(Math.min(...pitch) - grid.width, grid.thickness)
      assert.equal(text(cad.sectionDxf(rows, section)).match(/0\nLWPOLYLINE\n/g)?.length, 13)
    },
  )
}
test('full rows persist expressions, invalidate stale analytic stock and replay downstream cuts', () => {
  const round = feature({ shape: 1, width: 60, depth: 8, parameters: 'let web = 2' })
  const f = {
    ...grid,
    parameters: 'nx = 3\nny = 2\nthickness = web\nwidth = web * 3\nradius = 2\nangle = 23\noffset_x = 3',
  }
  const doc = decode([round, f])
  assert.equal(doc.features[1].parameters, f.parameters)
  assert.throws(() => removeFeature(doc, 0), /cell grid/)
  const blank = cad.build([round])!
  assert.ok(blank.analytic)
  const p = cad.build(doc.features)!
  assert.equal(p.analytic, null)
  near(p.volume, blank.volume - 6 * cells[0].area * 8)
  const next = feature({ width: 4, length: 3, x: 22, cut: true, through: true })
  const cut = cad.build([...doc.features, next])!
  near(cut.volume, p.volume - 4 * 3 * 8)
  assert.equal(cut.topology.euler, -12)
  const post = cad.build([...doc.features, next, feature({ transform: 3, factor: 1.5 })])!
  near(post.volume, cut.volume * 1.5 ** 3)
  assert.equal(cad.build([round, { ...f, hidden: true }])!.analytic?.volume, blank.analytic.volume)
  assert.throws(() => cad.build([round, { ...f, parameters: 'ny = 2.5' }]))
  assert.throws(() => cad.build([round, { ...f, parameters: 'depth = 2' }]))
})
test('a suppressed sketch disables the selected face and its grid, and cell floors can take later operations', () => {
  const stock = feature({ sketch: true, width: 60, length: 40 })
  const pad = feature({ profile: 1, depth: 8 })
  const f = { ...grid, reference: 2, open_face: 1, through: false, nx: 2, ny: 2 }
  const drill = feature({ shell_kind: 25, reference: 3, face: 1016, width: 3, depth: 2, cut: true })
  assert.equal(cad.build([{ ...stock, hidden: true }, pad, f, drill]), null)
  const drilled = cad.build([stock, pad, f, drill])!
  const pockets = cad.build([stock, pad, f])!
  near(pockets.volume - drilled.volume, 2 * 64 * Math.sin(Math.PI / 64) * 2.25)
  const restore = cad.build([stock, pad, { ...f, hidden: true }, drill])!
  assert.ok(restore.inactive.has(3))
  near(restore.volume, 60 * 40 * 8)
  assert.throws(() => cad.build([stock, pad, { ...f, nx: 1 }, drill]))
})
test('an oblique plate remains rectangular in its local frame and carries stable floor and wall references', () => {
  const move = feature({ transform: 1, angle: 41, dir_x: 3, dir_y: -2, dir_z: 1 })
  const f = { ...grid, through: false, width: 4 }
  const rows = [block, move, f]
  const p = cad.build(rows)!
  near(p.volume, volume - 9 * 8 * Math.sqrt(3) * f.depth)
  const wall = feature({ sketch: true, reference: 3, face: 2, width: 1, length: 1 })
  assert.equal(cad.build([...rows, wall])!.frames.get(3)?.error, 0)
  const changed = cad.build([block, move, { ...f, open_face: 2 }, wall])!
  assert.equal(changed.frames.get(3)?.error, 25)
})
test('edge clearance includes previous holes, their far openings and every point along a cell edge', () => {
  const stock = { ...block, depth: 8 }
  const square = { ...grid, open_face: 1, nx: 1, ny: 1, radius: 2 }
  const drill = feature({ shape: 1, width: 2, x: 6, y: 1, through: true, cut: true })
  const plate = cad.build([stock, drill])!
  const p = cad.build([stock, drill, square])!
  near(p.volume, plate.volume - 8 * 36)
  assert.equal(p.analytic, null)
  assert.throws(() => cad.build([stock, { ...drill, x: 5.99 }, square]))
  assert.throws(() => cad.build([stock, { ...drill, x: 1 }, square]))
  const back = { ...drill, through: false, depth: 3, reverse: true, x: 1 }
  assert.throws(() => cad.build([stock, back, square]))
  assert.throws(() => cad.build([stock, back, { ...square, through: false, depth: 6 }]))
  assert.equal(cad.build([stock, back, { ...square, through: false, depth: 3 }])!.topology.euler, 2)
  assert.throws(() => cad.build([stock, { ...square, offset_x: 42, radius: 0 }]))
})
test('dense grids are bounded, and invalid linked cells fail before returning a partial result', () => {
  const dense = cad.build([block, { ...grid, width: 3, nx: 8, ny: 8 }])!
  assert.equal(dense.topology.euler, -126)
  near(dense.volume, volume - 64 * 4.5 * Math.sqrt(3) * 44)
  const stl = cad.stl(dense)
  assert.equal(stl.length, 84 + (50 * dense.mesh.triVerts.length) / 3)
  assert.match(text(cad.step(dense)), /CLOSED_SHELL/)
  for (const patch of [
    { face: 0 },
    { open_face: 6 },
    { cut: false },
    { reference: 2 },
    { polar: true },
    { nx: 0 },
    { nx: 9, ny: 8 },
  ]) {
    assert.throws(() => decode([block, { ...grid, ...patch }]))
    assert.throws(() => cad.build([block, { ...grid, ...patch }]))
  }
  for (const patch of [
    { width: 0 },
    { thickness: 0 },
    { radius: -1 },
    { angle: 10001 },
    { through: false, depth: 44 },
    { offset_x: 50 },
    { face: 3 },
    { shape: 1 },
    { radius: 68 },
  ]) {
    assert.throws(() => cad.build([block, { ...grid, ...patch }]))
  }
  assert.throws(() => cad.build([feature({ shape: 1, width: 50 }), { ...grid, face: 11 }]))
})

test('Skip incomplete preserves station IDs across edits and checks both skins, including micron changes', () => {
  const stock = { ...block, width: 24, length: 20, depth: 8 }
  const fit = { ...grid, nx: 3, ny: 1, open_face: 4, thickness: 2, radius: 1, through: false }
  const blind = [-0.00001, 0, 0.00001].map((offset_x) => cad.build([stock, { ...fit, offset_x }])!)
  for (const [i, p] of blind.entries()) {
    near(p.volume, 24 * 20 * 8 - (i === 1 ? 3 : 2) * 36 * fit.depth)
    const codes = [...p.frames.values()].flatMap((r) => (r.face?.owner === 1 ? [r.face.code] : []))
    assert.equal(codes.includes(1), i !== 0)
    assert.equal(codes.includes(31), i !== 2)
    assert.ok(codes.includes(16))
  }
  const back = feature({ shape: 1, width: 1, depth: 3, cut: true, reverse: true })
  const vent = { ...fit, through: true }
  const through = cad.build(decode([stock, back, vent]).features)!
  near(through.volume, cad.build([stock, back])!.volume - 2 * 36 * 8)
  assert.equal(through.topology.euler, -2)
  const first = cad.build([stock, back, fit])!
  near(first.volume, cad.build([stock, back])!.volume - 3 * 36 * fit.depth)
  assert.throws(() => cad.build([stock, back, { ...fit, depth: 6 }]))
  assert.throws(() => cad.build([stock, back, { ...vent, open_face: 1 }]))
  assert.throws(() => cad.build([stock, { ...fit, offset_x: 90 }]))
})
test('rotated cells respect exact clearance to round holes between adjacent mesh vertices', () => {
  const theta = Math.PI / 128
  const hole = (d: number) =>
    feature({ shape: 1, width: 10, x: d * Math.cos(theta), y: d * Math.sin(theta), through: true, cut: true })
  const f = { ...grid, open_face: 1, radius: 2, nx: 1, ny: 1, angle: 180 / 128 }
  assert.throws(() => cad.build([block, hole(9.99999), f]))
  assert.equal(cad.build([block, hole(10), f])!.topology.euler, -2)
  const partial = {
    ...f,
    nx: 3,
    offset_x: -7.5 * Math.cos(theta),
    offset_y: -7.5 * Math.sin(theta),
    open_face: 4,
  }
  assert.equal(cad.build([block, hole(9.99999), partial])!.topology.euler, -4)
  assert.equal(cad.build([block, hole(10), partial])!.topology.euler, -6)
})
test('a semicircular slot end facing a grid obeys clearance along the true arc on both skins', () => {
  const theta = Math.PI / 128
  const slot = (d: number, reverse = false) =>
    feature({
      shape: 2,
      width: 20,
      length: 10,
      x: 5 + d * Math.cos(theta),
      y: d * Math.sin(theta),
      through: !reverse,
      depth: 3,
      reverse,
      cut: true,
    })
  const f = { ...grid, open_face: 1, radius: 2, nx: 1, ny: 1, angle: 180 / 128 }
  for (const rear of [true, false]) {
    assert.throws(() => cad.build([block, slot(9.99999, rear), f]))
    assert.equal(cad.build([block, slot(10, rear), f])!.topology.euler, rear ? 0 : -2)
  }
})
