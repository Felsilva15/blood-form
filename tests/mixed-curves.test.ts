import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const path = [
  { x: 0, y: 0 },
  { x: 48, y: 0 },
  { x: 48, y: 20 },
  { x: 0, y: 20 },
]
const seed = feature({ name: 'Seed', sketch: true, shape: 4, width: 48, length: 20, path })
const bend = (reference: number, guide_edge: number, spline_start: number, spline_end: number) =>
  feature({
    name: 'Bend',
    sketch: true,
    shape: 4,
    sketch_op: 6,
    reference,
    guide_edge,
    spline_start,
    spline_end,
  })
const arc = (reference: number, guide_edge: number, arc_height: number) =>
  feature({
    name: 'Arc',
    sketch: true,
    shape: 4,
    sketch_op: 5,
    reference,
    guide_edge,
    arc_height,
  })
const rows = [seed, arc(1, 2, -10), bend(2, 1, -8, -4), bend(3, 3, -4, -8)]
const extrude = feature({ name: 'Lever', profile: 4, depth: 5 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const resolved = (features: Feature[]) => cad.resolveSketches(features).at(-1)!
const svg = (f: Feature) => text(cad.svg(f))
const dxf = (f: Feature) => text(cad.dxf(f))

test('two cubic flanks and an arc retain their exact exported controls and editable history', () => {
  const doc = readProject(JSON.stringify({ ...empty(), features: [...rows, extrude] }))
  const original = JSON.stringify(doc)
  const part = cad.build(doc.features)!
  const section = 48 * (20 + 6 * (1 - 1 / (28 * 28))) + 50 * 36 * Math.sin(Math.PI / 36)
  near(part.volume, 5 * section)
  assert.equal(part.topology.euler, 2)
  assert.equal(cad.boundary(part).shells.length, 1)
  const profile = resolved(doc.features.slice(0, -1))
  assert.equal(profile.path.length, 93)
  const file = dxf(profile)
  assert.match(file, /\n70\n13\n71\n3\n72\n17\n73\n13\n74\n0\n/)
  assert.equal(file.match(/\nSPLINE\n/g)?.length, 1)
  const weights = [...file.matchAll(/\n41\n([^\n]+)/g)].map((m) => Number(m[1]))
  const controls = [...file.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g)].map((m) => m.slice(1).map(Number))
  assert.equal(controls.length, 13)
  assert.equal(weights.length, 13)
  assert.deepEqual(controls.slice(0, 4), [
    [-24, -10],
    [-8, -18],
    [8, -14],
    [24, -10],
  ])
  assert.deepEqual(controls[0], controls[12])
  for (let i = 0; i <= 12; i++) {
    const t = i / 12
    const basis = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3].map(
      (v, j) => v * weights[3 + j],
    )
    const [x, y] = [0, 1].map(
      (k) => basis.reduce((v, c, j) => v + c * controls[3 + j][k], 0) / basis.reduce((a, b) => a + b),
    )
    near((x - 24) ** 2 + y * y, 100)
    assert(x >= 24 - 1e-8)
  }
  const drawing = svg(profile)
  assert.equal(drawing.match(/ C /g)?.length, 2)
  assert.match(drawing, / A 10\.0 10\.0 0 0 1 24\.0 10\.0/)
  assert.equal(JSON.stringify(doc), original)
  assert.throws(() => removeFeature(doc, 2), /dependent/)
  doc.features[1].parameters = 'let nose = 5\narc_height = -nose'
  doc.features[2].parameters = 'spline_start = -nose'
  assert(cad.build(doc.features)!.volume < part.volume)
  const updated = resolved(doc.features.slice(0, -1))
  assert.match(svg(updated), / A 12\.5 12\.5 /)
  doc.features[2].hidden = true
  assert.equal(cad.build(doc.features), null)
  assert(resolved(doc.features.slice(0, -1)).hidden)
})

test('multiple cubics support closing inflections, mixed ordering and repeated placements', () => {
  const source = { ...seed, x: 6, y: 8, angle: 31, support: 1, z: 4 }
  const curves = [source, bend(1, 4, -4, 4), bend(2, 1, -4, -4)]
  const all = resolved(curves)
  assert.match(dxf(all), /\n70\n9\n71\n3\n/)
  assert.doesNotMatch(dxf(all), /\n41\n/)
  assert.equal(svg(all).match(/ C /g)?.length, 2)
  const fs = [...curves, arc(3, 2, -6), arc(4, 3, -2)]
  const f = resolved(fs)
  assert.equal(svg(f).match(/ A /g)?.length, 2)
  assert.equal(svg(f).match(/ C /g)?.length, 2)
  const tool = { ...extrude, profile: 5, nx: 2, dx: 100 }
  const patterned = [...fs, tool]
  assert.equal(text(cad.patternDxf(patterned)).match(/\nSPLINE\n/g)?.length, 2)
  assert.equal(text(cad.patternSvg(patterned)).match(/ A /g)?.length, 4)
  assert.equal(cad.build(patterned)!.topology.euler, 4)
  const guide = feature({ sketch: true, shape: 1, width: 300, support: 1, z: 4 })
  const pathRows = [...fs, guide, { ...tool, pattern_guide: 6, pattern_follow: true, nx: 3 }]
  assert.equal(text(cad.patternSvg(pathRows)).match(/ C /g)?.length, 6)
  assert.equal(text(cad.patternDxf(pathRows)).match(/\nSPLINE\n/g)?.length, 3)
})

test('mixed profiles reject reused chords, malformed controls, tangencies and stale curve annotations', () => {
  for (const invalid of [
    bend(2, 2, 1, 2),
    bend(2, 3, 0, 0),
    bend(2, 3, 0, -10001),
    arc(2, 2, 1),
    { ...bend(2, 1, 1, 2), arc_height: 1 },
  ])
    assert.throws(() => cad.build([seed, rows[1], invalid]))
  const touching = [{ ...seed, width: 20, length: 8 }, bend(1, 1, 5, 2), bend(2, 3, -2, 13)]
  assert.throws(() => cad.build(touching))
  assert.doesNotThrow(() => cad.build([{ ...seed, width: 20, length: 8.01 }, ...touching.slice(1)]))
  const f = resolved(rows) as Feature & {
    curve_segments: { edge: number; spans: number; rise: number; a: number; b: number }[]
  }
  const [a, b, c] = f.curve_segments
  for (const wrong of [
    { ...f, arc_edge: 2 },
    { ...f, spline_a: 1 },
    ...[
      [a],
      [b, a, c],
      [a, a, c],
      [a, { ...b, rise: 5 }, c],
      [{ ...a, spans: 26 }, b, c],
      [a, b, { ...c, a: -7 }],
    ].map((curve_segments) => ({ ...f, curve_segments })),
  ]) {
    assert.throws(() => svg(wrong))
    assert.throws(() => dxf(wrong))
  }
  f.path[15].x += 0.01
  assert.throws(() => dxf(f))
  assert.throws(() => svg(f))
})

test('twelve Bézier sides fill the sample budget and a thirteenth corner preserves the prior valid sketch', () => {
  const chain = (n: number) => [
    {
      ...seed,
      width: 100,
      length: 100,
      path: Array.from({ length: n }, (_, i) => ({
        x: Math.cos((2 * Math.PI * i) / n),
        y: Math.sin((2 * Math.PI * i) / n),
      })),
    },
    ...Array.from({ length: 12 }, (_, i) => bend(i + 1, i + 1, -1, -1)),
  ]
  const full = resolved(chain(12))
  assert.equal(full.path.length, 96)
  assert.equal(svg(full).match(/ C /g)?.length, 12)
  assert.match(dxf(full), /\n73\n37\n/)
  const over = chain(13)
  assert.throws(() => cad.resolveSketches(over), /spline/i)
  assert.equal(svg(resolved(over.slice(0, -1))).match(/ C /g)?.length, 11)
})
