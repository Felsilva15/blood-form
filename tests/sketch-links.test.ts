import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import {
  componentPart,
  empty,
  feature,
  readProject,
  removeFeature,
  swapFeatures,
  type Feature,
} from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' differs from ' + b)
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const target = feature({
  name: 'Locator',
  sketch: true,
  shape: 4,
  width: 20,
  length: 12,
  path: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 12 },
    { x: 12, y: 10 },
    { x: 0, y: 12 },
  ],
  constraints: [0, 1, 2, 4].map((a) => ({ kind: 5, a })),
})
const source = feature({
  name: 'Right guide',
  sketch: true,
  shape: 4,
  support: 2,
  z: 4,
  width: 14,
  length: 6,
  path: [
    { x: 0, y: 0 },
    { x: 14, y: 0 },
    { x: 14, y: 6 },
    { x: 0, y: 6 },
  ],
})
const gauge = feature({ name: 'Gauge', sketch: true, shape: 1, width: 10 })
const line = feature({
  name: 'Guide line',
  sketch: true,
  shape: 4,
  sketch_op: 15,
  reference: 1,
  reference_b: 2,
  guide_edge: 4,
  link_edge: 1,
  sketch_link: 3,
})
const contact = feature({
  name: 'Gauge contact',
  sketch: true,
  shape: 4,
  sketch_op: 15,
  reference: 4,
  reference_b: 3,
  guide_edge: 4,
  sketch_link: 5,
})
const solid = feature({ name: 'Rib', profile: 5, depth: 6 })
const full = [target, source, gauge, line, contact, solid]
const points = (f: Feature) =>
  [...text(cad.dxf(f)).matchAll(/^10\n([^\n]+)\n20\n([^\n]+)/gm)].map((m) => [Number(m[1]), Number(m[2])])

test('link a notch to two independent sketches across planes and track dimensions through v1 and profile exports', () => {
  for (const d of [8.5, 9.99, 10, 10.01, 12, 13.5]) {
    const part = doc([
      target,
      source,
      { ...gauge, parameters: 'let gaugeDiameter = ' + d + '\nwidth = gaugeDiameter' },
      line,
      contact,
      solid,
    ])
    const rows = componentPart(part).features
    const before = JSON.stringify(rows)
    const sketches = cad.resolveSketches(rows)
    const report = cad.analyzeSketchLink(rows, 4)
    assert.equal(report.rank, 10)
    assert.equal(report.degrees, 0)
    const level = Math.sqrt((d * d) / 4 - 16)
    near(sketches[4].path[3].x, 4)
    near(sketches[4].path[3].y, level)
    assert.equal(sketches[3].path[3].y, 4)
    const contour = points(sketches[4])
    assert.equal(contour.length, 5)
    near(contour[3][0], 4)
    near(contour[3][1], level)
    assert.match(text(cad.svg(sketches[4])), /<path/)
    assert.equal(cad.outline(sketches[4], 0).length, 15)
    const body = cad.build(rows)!
    near(body.volume, 6 * (180 + 10 * level))
    assert.equal(body.topology.euler, 2)
    assert.match(text(cad.step(body)), /CLOSED_SHELL/)
    assert.equal(JSON.stringify(rows), before)
    const copies = [...rows.slice(0, 5), { ...solid, nx: 2, dx: 30 }]
    near(cad.build(copies)!.volume, 2 * body.volume)
    assert.equal(text(cad.patternDxf(copies)).match(/0\nLWPOLYLINE/g)?.length, 2)
  }
})

test('a world-space vertex can drive a translated, rotated target and survives reference renumbering', () => {
  const rectangle = feature({
    ...target,
    angle: 90,
    x: 25,
    y: 5,
    path: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 12 },
      { x: 0, y: 12 },
    ],
    constraints: [
      { kind: 1, a: 0, b: 1 },
      { kind: 2, a: 1, b: 2 },
      { kind: 1, a: 2, b: 3 },
      { kind: 2, a: 3, b: 0 },
      { kind: 5, a: 2 },
    ],
  })
  // The source origin is (29,-2). Its first vertex, rotated by 90°, is
  // (32,-6). In the target frame it is (-11,-7), opposite a pin at (10,6).
  const guide = { ...source, width: 8, length: 6, angle: 90, x: 29, y: -2, z: 17, support: 0 }
  const copy = { ...line, reference: 2, reference_b: 3, guide_edge: 1, sketch_link: 1 }
  const saved = doc([gauge, rectangle, guide, copy, { ...solid, profile: 4 }])
  const volume = 21 * 13 * 6
  near(cad.build(saved.features)!.volume, volume)
  const link = cad.resolveSketches(saved.features)[3]
  near(link.x, 25.5)
  near(link.y, 4.5)
  const path = points(link)
  near(path[0][0], 32)
  near(path[0][1], -6)
  near(path[2][0], 19)
  near(path[2][1], 15)
  assert.throws(() => removeFeature(saved, 2), /dependent/)
  assert.throws(() => removeFeature(saved, 1), /dependent/)
  removeFeature(saved, 0)
  assert.equal(saved.features[2].reference, 1)
  assert.equal(saved.features[2].reference_b, 2)
  swapFeatures(saved.features, 0, 1)
  assert.equal(saved.features[2].reference, 2)
  assert.equal(saved.features[2].reference_b, 1)
  near(cad.build(doc(saved.features).features)!.volume, volume)
  swapFeatures(saved.features, 1, 2)
  assert.throws(() => cad.build(saved.features))
  assert.throws(() => doc(saved.features))
})

test('links follow a solved source dimension, including a closing edge, with unlimited point-on-line extent', () => {
  const outline = { ...source, support: 0, z: 5, x: -5, y: 3, width: 4, length: 2, parameters: 'length = 4' }
  for (const [k, x, y] of [
    [1, -7, 5],
    [2, -7, 3],
    [3, -7, 4],
  ]) {
    const link = { ...line, sketch_link: k, link_edge: 4 }
    const resolved = cad.resolveSketches([target, outline, link])[2]
    near(resolved.path[3].x, x)
    near(resolved.path[3].y, y)
  }
  const guide = { ...outline, y: -10 }
  const extended = cad.resolveSketches([target, guide, { ...line, link_edge: 4 }])[2]
  near(extended.path[3].x, -7)
  near(extended.path[3].y, 4)
})

test('link failures are stable across preview, replay, suppression and v1 decoding', () => {
  const replay = (a: Feature, b: Feature) => [target, source, a, line, b, solid]
  for (const bad of [
    { ...contact, guide_edge: 6 },
    { ...contact, sketch_link: 9 },
    { ...contact, reference_b: 1 },
    { ...contact, reference_b: 6 },
    { ...contact, reference_b: 4 },
    { ...contact, link_edge: 1 },
    { ...contact, reference: 3 },
    { ...contact, sketch_link: 3 },
  ]) {
    const fs = replay(gauge, bad)
    assert.throws(() => cad.build(fs))
    assert.throws(() => cad.resolveSketches(fs))
  }
  for (const b of [
    { ...contact, sketch_link: 0 },
    { ...contact, link_edge: 0.5 },
    { ...contact, reference_b: 4 },
    { ...contact, sketch_link: 1 },
    { ...contact, reference: 5 },
    { ...contact, sketch_op: 0 },
  ]) {
    assert.throws(() => doc(replay(gauge, b)))
  }
  for (const g of [
    { ...gauge, width: 7 },
    { ...gauge, support: 1 },
    { ...gauge, ny: 2, dy: 12 },
  ]) {
    assert.throws(() => cad.resolveSketches(replay(g, contact)))
    assert.throws(() => cad.build(replay(g, contact)))
  }
  for (let i = 0; i < 4; i++) {
    const fs = structuredClone(full)
    fs[i].hidden = true
    const inactive = cad.resolveSketches(fs)[4]
    assert.ok(inactive.hidden)
    assert.throws(() => cad.dxf(inactive))
    assert.throws(() => cad.svg(inactive))
    assert.throws(() => cad.analyzeSketchLink(fs, 4))
    assert.equal(cad.build(fs), null)
    fs[i].hidden = false
    near(cad.build(fs)!.volume, 1260)
  }
})
