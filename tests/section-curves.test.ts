import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { feature, empty, readProject, swapFeatures } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const plate = feature({ width: 40, length: 24, depth: 8 })
const slot = feature({ width: 6, length: 4, cut: true, through: true, nx: 2, dx: 16 })
const datum = feature({ name: 'Mid height', datum: 1, z: 4 })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const section = { axis: 2, percent: 50 }

test('two through slots remain signed inner contours in the datum frame and in the DXF', () => {
  const rows = [plate, datum, slot]
  const original = JSON.stringify(rows)
  const result = cad.sectionCurves(rows, { reference: 2 })
  assert.equal(JSON.stringify(rows), original)
  assert.deepEqual(result.origin, { x: 0, y: 0, z: 4 })
  near(result.area, 912)
  near(result.perimeter, 168)
  assert.deepEqual(
    result.loops.map((loop) => loop.points.length),
    [4, 4, 4],
  )
  const areas = result.loops.map((loop) => loop.signed_area)
  near(areas[0], 960)
  near(areas[1], -24)
  near(areas[2], -24)
  const drawing = text(cad.sectionDxf(rows, { reference: 2 }))
  assert.equal(drawing.match(/0\nLWPOLYLINE\n/g)?.length, 3)
  assert.equal(drawing.match(/90\n4\n70\n1\n/g)?.length, 3)
  assert.match(drawing, /\$INSUNITS\n70\n4\n/)
  assert.doesNotMatch(drawing, /NaN|Infinity|3DFACE/)
  assert.equal(drawing, text(cad.sectionDxf(rows, section)))
  near(cad.build(rows)!.volume, 7296)
})

test('disconnected rings, a nested island and a faceted round through-hole give distinct loops', () => {
  const multi = cad.sectionCurves([{ ...plate, nx: 2, dx: 60 }], section)
  assert.equal(multi.loops.length, 2)
  near(multi.area, 1920)
  near(multi.perimeter, 256)
  assert(multi.loops.every((loop) => loop.signed_area > 0))
  const pocket = feature({ width: 20, length: 10, through: true, cut: true })
  const island = feature({ width: 6, length: 4, depth: 8 })
  const nested = cad.sectionCurves([plate, pocket, island], section)
  near(nested.area, 784)
  assert.deepEqual(
    nested.loops.map((loop) => Math.round(loop.signed_area)).sort((a, b) => a - b),
    [-200, 24, 960],
  )
  const annulus = cad.sectionCurves([feature({ shape: 8, width: 30, length: 10, depth: 5 })], section)
  assert.equal(annulus.loops.length, 2)
  near(annulus.area, 64 * (225 - 25) * Math.sin(Math.PI / 64))
  assert(annulus.loops[1].signed_area < 0)
})

test('X, Y, Z and oblique sections preserve local coordinates and match a tilted datum', () => {
  const block = { ...plate, x: 6, y: 4, z: 3 }
  const right = cad.sectionCurves([block], { axis: 0, percent: 25 })
  near(right.origin.x, -4)
  near(right.area, 24 * 8)
  near(Math.min(...right.loops[0].points.map((p) => p.x)), -8)
  near(Math.max(...right.loops[0].points.map((p) => p.y)), 11)
  const front = cad.sectionCurves([block], { axis: 1, percent: 25 })
  near(front.origin.y, -2)
  near(front.area, 40 * 8)
  near(Math.min(...front.loops[0].points.map((p) => p.x)), -14)
  const top = cad.sectionCurves([block], { axis: 2, percent: 25 })
  near(top.origin.z, 5)
  near(top.area, 40 * 24)
  const cube = feature({ width: 20, length: 20, depth: 20 })
  const diagonal = cad.sectionCurves([cube], { axis: 3, percent: 50, normal: { x: 1, y: 1, z: 0 } })
  near(diagonal.area, 400 * Math.SQRT2)
  near(diagonal.perimeter, 40 * (1 + Math.SQRT2))
  assert.equal(diagonal.loops[0].points.length, 4)
  const tilted = feature({ datum: 5, dir_x: 1, dir_y: 1, dir_z: 0, x: 1, y: -1, z: 10 })
  const local = cad.sectionCurves([cube, tilted], { reference: 2 })
  near(local.area, diagonal.area)
  assert.deepEqual(local.origin, { x: 1, y: -1, z: 10 })
  for (const { x, y } of local.loops[0].points) {
    near(local.origin.x + x * local.u.x + y * local.v.x + local.origin.y + x * local.u.y + y * local.v.y, 0)
    near(Math.abs(x * local.u.z + y * local.v.z), 10)
  }
})

test('replayed parameters, reordered features, suppression and coplanar contact follow the final solid', () => {
  const doc = readProject(
    JSON.stringify({
      ...empty(),
      features: [{ ...plate, parameters: 'let size = 50\nwidth = size' }, datum, slot],
    }),
  )
  swapFeatures(doc.features, 0, 1)
  near(cad.sectionCurves(doc.features, { reference: 1 }).area, 1152)
  doc.features[2].hidden = true
  near(cad.sectionCurves(doc.features, { reference: 1 }).area, 1200)
  doc.features[1].parameters = 'width = 60'
  near(cad.sectionCurves(doc.features, { reference: 1 }).area, 1440)
  const step = feature({ width: 8, length: 6, depth: 4, z: 8 })
  const atStep = cad.sectionCurves([plate, step, { ...datum, z: 8 }], { reference: 3 })
  near(atStep.area, 48)
  assert.equal(atStep.loops.length, 1)
})

test('invalid, open, coincident and tangent cuts publish no partial curves or drawings', () => {
  for (const cut of [
    { reference: 1 },
    { reference: 3 },
    { axis: 4, percent: 50 },
    { axis: 0, percent: 0 },
    { axis: 2, percent: 100 },
    { axis: 3, percent: 50, normal: { x: 0, y: 0, z: 0 } },
  ]) {
    assert.throws(() => cad.sectionCurves([plate, datum], cut))
    assert.throws(() => cad.sectionDxf([plate, datum], cut))
  }
  for (const target of [
    { ...datum, hidden: true },
    { ...datum, z: 0 },
    { ...datum, z: 8 },
    { ...datum, z: 9 },
    { ...datum, datum: 3 },
  ]) {
    assert.throws(() => cad.sectionCurves([plate, target], { reference: 2 }))
    assert.throws(() => cad.sectionDxf([plate, target], { reference: 2 }))
  }
  assert.throws(() => cad.sectionCurves([datum], { reference: 1 }))
  const cylinder = feature({ shape: 1, width: 20, depth: 8 })
  assert.throws(() => cad.sectionCurves([cylinder, { ...datum, support: 2, z: 10 }], { reference: 2 }))
  near(cad.sectionCurves([plate, datum], section).area, 960)
})

test('an enclosed cavity opens only at the right elevations and a plane in a gap has no curve', () => {
  const cube = feature({ width: 20, length: 20, depth: 20 })
  const cavity = feature({ width: 10, length: 10, depth: 10, z: 15, cut: true })
  const through = cad.sectionCurves([cube, cavity], section)
  near(through.area, 300)
  assert.equal(through.loops.length, 2)
  const above = cad.sectionCurves([cube, cavity], { axis: 2, percent: 90 })
  near(above.area, 400)
  assert.equal(above.loops.length, 1)
  const diagonal = cad.sectionCurves([cube], { axis: 3, percent: 50, normal: { x: 1, y: 1, z: 1 } })
  near(diagonal.area, 300 * Math.sqrt(3))
  assert.equal(diagonal.loops[0].points.length, 6)
  assert.throws(() => cad.sectionCurves([{ ...cube, nx: 2, dx: 40 }], { axis: 0, percent: 50 }), /interior/)
  assert.throws(() => cad.sectionDxf([cube, { ...cube, x: 20, y: 20 }], section), /manifold/)
})

test('large round contours resize both the curve and DXF output buffers without truncation', () => {
  const tube = feature({ shape: 8, width: 30, length: 10, depth: 5, nx: 2, dx: 40 })
  const annulus = cad.sectionCurves([tube], section)
  assert.equal(annulus.loops.length, 4)
  assert.equal(
    annulus.loops.reduce((total, loop) => total + loop.points.length, 0),
    512,
  )
  const file = cad.sectionDxf([tube], section)
  assert(file.length > 8192)
  const drawing = text(file)
  assert.equal(drawing.match(/\n90\n128\n70\n1\n/g)?.length, 4)
  assert.equal(drawing.match(/\n8\nHOLE\n/g)?.length, 2)
  assert.match(drawing, /0\nENDSEC\n0\nEOF\n$/)
})
