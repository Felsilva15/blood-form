import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const rail = feature({
  name: 'Guide',
  sketch: true,
  shape: 4,
  width: 40,
  length: 20,
  path: [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 20 },
    { x: 0, y: 20 },
  ],
})
const pad = feature({ name: 'Pads', width: 6, length: 2, depth: 3, nx: 6, pattern_guide: 1 })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
test('equal arc lengths along a polyline place six pads without duplicating the seam', () => {
  const p = cad.build([rail, pad])!
  assert.equal(p.topology.shells, 6)
  near(p.volume, 216)
  near(p.box.min[0], -23)
  near(p.box.max[1], 11)
  near(p.centroid[0], 0)
  const turned = cad.build([rail, { ...pad, pattern_follow: true }])!
  near(turned.box.max[1], 13)
  near(turned.box.min[1], -13)
  assert.equal(new TextDecoder().decode(cad.step(turned)).match(/=CLOSED_SHELL\(/g)?.length, 6)
  const shifted = cad.build([{ ...rail, x: 6, y: 9, angle: 90 }, pad])!
  near(shifted.centroid[0], 6)
  near(shifted.centroid[1], 9)
  near(shifted.box.max[1], 30)
})

test('partial and reversed patterns include both ends, and DXF uses the evaluated stations', () => {
  const arc = feature({ sketch: true, shape: 1, width: 40 })
  const holes = feature({ shape: 1, depth: 2, width: 4, nx: 3, pattern_guide: 1, pattern_span: -50 })
  const p = cad.build([arc, holes])!
  near(p.centroid[1], -20 / 3)
  near(p.box.max[1], 2)
  const text = new TextDecoder().decode(cad.patternDxf([arc, holes]))
  const centers = [...text.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g)]
  assert.equal(centers.length, 3)
  near(Number(centers[0][1]), 20)
  near(Number(centers[1][2]), -20)
  near(Number(centers[2][1]), -20)
  const partial = cad.build([arc, { ...holes, pattern_start: 25, pattern_span: 50 }])!
  near(partial.centroid[0], -20 / 3)
})

test('a linked guide drives cuts on a parallel support and respects suppression', () => {
  const base = feature({ width: 80, length: 50, depth: 10 })
  const hole = feature({ ...pad, pattern_guide: 2, cut: true, through: true })
  const p = cad.build([base, rail, hole])!
  near(p.volume, 40000 - 6 * 12 * 10)
  assert.equal(p.topology.euler, -10)
  const inactive = cad.build([base, { ...rail, hidden: true }, hole])!
  near(inactive.volume, 40000)
  assert.ok(inactive.inactive.has(2))
  const fromFront = cad.build([
    { ...rail, support: 1 },
    feature({ sketch: true, support: 1, width: 6, length: 2 }),
    { ...pad, profile: 2 },
  ])!
  near(fromFront.box.min[1], -3)
  near(fromFront.box.max[2], 11)
})

test('reject invalid path dependencies, coincident runs and incompatible support normals', () => {
  for (const row of [
    { pattern_guide: 2 },
    { nx: 1 },
    { ny: 2 },
    { polar: true },
    { pattern_span: 0 },
    { pattern_span: -101 },
    { pattern_start: 110 },
  ]) {
    assert.throws(() => cad.build([rail, { ...pad, ...row }]))
  }
  assert.throws(() => cad.build([{ ...rail, support: 2 }, pad]))
  assert.throws(() => cad.build([feature({}), pad]))
  assert.throws(() => cad.build([rail, { ...pad, pattern_guide: 0, pattern_follow: true }]))
  const doc = readProject(JSON.stringify({ ...empty(), features: [rail, feature({ sketch: true }), pad] }))
  swapFeatures(doc.features, 0, 1)
  assert.equal(doc.features[2].pattern_guide, 2)
  assert.throws(() => removeFeature(doc, 1))
  removeFeature(doc, 0)
  assert.equal(doc.features[1].pattern_guide, 1)
  near(cad.build(doc.features)!.volume, 216)
})

test('suppressed references cannot move or drill only the analytic export', () => {
  const plate = feature({ width: 80, length: 50, depth: 10 })
  const bore = feature({ shape: 1, width: 4, depth: 10, through: true, cut: true })
  const blocked = cad.build([plate, { ...rail, hidden: true }, { ...bore, pattern_guide: 2, nx: 2 }])!
  near(blocked.analytic?.volume ?? blocked.volume, 40000)
  const fixed = cad.build([
    plate,
    bore,
    feature({ datum: 3, hidden: true }),
    feature({ transform: 1, reference: 3, x: 30 }),
  ])!
  near((fixed.analytic ?? fixed).centroid[0], 0)
  const round = feature({ shape: 1, width: 24 })
  const union = cad.build([
    round,
    { ...round, x: 12 },
    feature({ datum: 3, hidden: true }),
    feature({ transform: 1, reference: 3, x: 30 }),
  ])!
  near((union.analytic ?? union).centroid[0], 6)
})

const node = (x: number, y = 0) => ({ x, y, z: 0 })
const openPath = feature({ datum: 39, rail: [node(0), node(20), node(20, 20)] })
const stamps = feature({ width: 6, length: 2, depth: 3, nx: 3, pattern_guide: 1, pattern_follow: true })
test('open guides include both endpoints and follow the departing tangent for either direction', () => {
  const forward = cad.build([openPath, stamps])!
  near(forward.volume, 108)
  near(forward.box.max[0], 21)
  near(forward.box.max[1], 23)
  const back = { ...stamps, pattern_start: 100, pattern_span: -100 }
  const reversed = cad.build([openPath, back])!
  near(reversed.box.max[0], 23)
  near(reversed.box.max[1], 23)
  near(cad.build([{ ...openPath, reverse: true }, stamps])!.box.max[0], 23)
  assert.throws(() => cad.build([openPath, { ...stamps, pattern_span: -100 }]))
  assert.throws(() => cad.build([openPath, { ...stamps, pattern_start: 25 }]))
  assert.throws(() => cad.build([{ ...openPath, support: 1 }, stamps]))
  const onFront = cad.build([
    { ...openPath, support: 1 },
    feature({ sketch: true, support: 1, width: 6, length: 2 }),
    { ...stamps, profile: 2 },
  ])!
  near(onFront.box.max[2], 23)
})
test('open arc placement is analytic and open cubics use arc length in DXF, SVG and the solid', () => {
  const arc = feature({ datum: 40, rail: [node(20), node(-20), node(0, -20)] })
  const mark = feature({ ...stamps, shape: 1, width: 2, nx: 4 })
  const centers = (guide: typeof arc) =>
    [
      ...new TextDecoder().decode(cad.patternDxf([guide, mark])).matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g),
    ].map((m) => [+m[1], +m[2]])
  const coords = centers(arc)
  assert.equal(coords.length, 4)
  ;[
    [20, 0],
    [0, 20],
    [-20, 0],
    [0, -20],
  ].forEach(([x, y], i) => {
    near(coords[i][0], x)
    near(coords[i][1], y)
  })
  const straight = feature({ datum: 41, rail: [node(0), node(1), node(2), node(30)] })
  const points = centers(straight)
  assert.equal(points.length, 4)
  points.forEach(([x, y], i) => {
    near(x, 10 * i)
    near(y, 0)
  })
  const svg = new TextDecoder().decode(cad.patternSvg([straight, mark]))
  assert.equal(svg.match(/<circle/g)?.length, 4)
  near(cad.build([straight, mark])!.centroid[0], 15)
})
test('patterns on point-driven open guides follow edits and become inactive with the underlying point', () => {
  const rows = [
    feature({ width: 80, length: 32, depth: 8 }),
    feature({ datum: 3, x: -25 }),
    feature({ datum: 3, x: 25 }),
    feature({ datum: 39, profiles: [2, 3] }),
    { ...stamps, cut: true, through: true, pattern_guide: 4 },
  ]
  const p = cad.build(rows)!
  near(p.volume, 80 * 32 * 8 - 3 * 6 * 2 * 8)
  rows[1].x = -15
  assert(cad.build(rows)!.centroid[0] < 0)
  rows[1].hidden = true
  const inactive = cad.build(rows)!
  near(inactive.volume, 80 * 32 * 8)
  assert(inactive.inactive.has(4))
})
