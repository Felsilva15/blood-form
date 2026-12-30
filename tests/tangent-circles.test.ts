import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' differs from ' + b)
const text = (v: Uint8Array) => new TextDecoder().decode(v)
const guide = (x: number, y: number, u: number, v: number) =>
  feature({
    name: 'Rail',
    datum: 39,
    rail: [
      { x, y, z: 0 },
      { x: u, y: v, z: 0 },
    ],
  })
const a = guide(-100, 0, 100, 0)
const b = guide(0, -100, 0, 100)
const c = guide(48, -27, -48, 45)
const two = feature({
  name: 'Two contacts',
  sketch: true,
  shape: 1,
  sketch_op: 16,
  radius: 2,
  reference: 1,
  reference_b: 2,
  guide_edge: 1,
  link_edge: 1,
})
const three = feature({
  ...two,
  name: 'Three contacts',
  sketch_op: 17,
  reference_c: 3,
  target_edge: 1,
  radius: 0,
})
const profile = (fs: Feature[]) => cad.resolveSketches(fs).at(-1)!
const saved = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const triangle = feature({
  name: 'Triangle',
  sketch: true,
  shape: 4,
  x: 6,
  y: 4.5,
  width: 12,
  length: 9,
  path: [
    { x: 0, y: 0 },
    { x: 12, y: 0 },
    { x: 0, y: 9 },
  ],
})
const inside = feature({ ...three, reference_b: 1, reference_c: 1, link_edge: 2, target_edge: 3 })
function check(f: Feature, x: number, y: number, r: number) {
  near(f.x, x)
  near(f.y, y)
  near(f.width, 2 * r)
  near(f.length, 2 * r)
  assert.equal(f.shape, 1)
  assert.equal(f.sketch_op, 0)
  assert.equal(f.radius, 0)
  assert.equal(cad.outline(f, 0).length, 384)
}

test('two crossing finite rails require an explicit quadrant and all four centers are tangent', () => {
  assert.throws(() => cad.build([a, b, two]), /multiple circles/)
  for (const [sketch_link, x, y] of [
    [1, -2, 2],
    [2, -2, -2],
    [3, 2, 2],
    [4, 2, -2],
  ]) {
    const row = { ...two, sketch_link }
    check(profile([a, b, row]), x, y, 2)
    const rectangle = feature({ sketch: true, width: 100, length: 10, y: -5 })
    check(profile([rectangle, b, { ...row, sketch_link: [0, 2, 1, 4, 3][sketch_link] }]), x, y, 2)
    assert.throws(() => cad.build([rectangle, b, two]), /multiple circles/)
  }
})

test('three directed lines have an incircle and three finite excircles when the guides are long enough', () => {
  assert.throws(() => cad.build([a, b, c, three]), /multiple circles/)
  for (const [sketch_link, x, y, r] of [
    [3, 3, 3, 3],
    [7, 18, 18, 18],
    [1, -6, 6, 6],
    [4, 9, -9, 9],
  ]) {
    const fs = [a, b, c, { ...three, sketch_link }]
    check(profile(saved(fs).features), x, y, r)
    near(Math.abs(0.6 * x + 0.8 * y - 7.2), r)
  }
  check(profile([triangle, inside]), 3, 3, 3)
  assert.throws(() => cad.resolveSketches([triangle, { ...inside, sketch_link: 5 }]))
  const gap = [guide(0, 0, 16, 0), guide(16, 6, 0, 6), guide(16, 0, 16, 6)]
  check(profile([...gap, three]), 13, 3, 3)
})

test('Front rails move the extrusion, formulas and sketch downloads without baking the solution into the document', () => {
  const left = { ...guide(-18, -10, 22, -10), support: 1 }
  const stop = { ...guide(-18, -10, -18, 18), support: 1 }
  const row = { ...two, parameters: 'radius = 3 + 3' }
  const doc = saved([left, stop, row, feature({ profile: 3, depth: 8 })])
  const f = cad.resolveSketches(doc.features)[2]
  check(f, -12, -4, 6)
  assert.match(text(cad.dxf(f)), /CIRCLE[\s\S]*\n10\n-12\.0\n20\n-4\.0\n40\n6\.0\n/)
  assert.match(text(cad.svg(f)), /<circle/)
  const p = cad.build(doc.features)!
  near(p.analytic!.volume, 288 * Math.PI)
  p.analytic!.centroid.forEach((v, i) => near(v, [-12, -4, -4][i]))
  assert.equal(p.topology.euler, 2)
  assert.match(text(cad.step(p)), /CYLINDRICAL_SURFACE/)
  assert.equal(doc.features[2].x, 0)
  doc.features[2].parameters = 'radius = 4'
  for (const v of doc.features[1].rail) v.x = -14
  assert.throws(() => cad.build(doc.features), /multiple circles/)
  doc.features[2].sketch_link = 3
  const edited = saved(doc.features)
  check(cad.resolveSketches(edited.features)[2], -10, -6, 4)
  near(cad.build(edited.features)!.analytic!.volume, 128 * Math.PI)
})

test('authored order survives rotation, reversed outline winding, resizing, links and suppression', () => {
  const reverse = { ...triangle, path: [...triangle.path].reverse(), angle: 90 }
  check(profile([reverse, inside]), 7.5, 1.5, 3)
  const rows = [{ ...triangle, width: 24, length: 18 }, inside, feature({ profile: 2, depth: 3 })]
  check(cad.resolveSketches(rows)[1], 0, 1.5, 6)
  const pattern = feature({ sketch: true, shape: 1, sketch_op: 4, nx: 2, dx: 20, reference: 2 })
  const p = cad.build([triangle, inside, pattern, feature({ profile: 3, depth: 3 })])!
  assert.equal(p.topology.shells, 2)
  const inactive = [{ ...a, hidden: true }, b, { ...two, sketch_link: 1 }]
  const off = profile(inactive)
  assert.equal(off.hidden, true)
  assert.throws(() => cad.dxf(off))
  assert.throws(() => cad.svg(off))
  assert.equal(cad.build([...inactive, feature({ profile: 3, depth: 4 })]), null)
})

test('reject parallel, skew and coincident lines, endpoint extensions, arcs and invalid references', () => {
  const rail = guide(0, 0, 12, 0)
  const leg = guide(0, 0, 0, 8)
  check(profile([rail, leg, { ...two, radius: 8 }]), 8, 8, 8)
  for (const fs of [
    [a, a, two],
    [a, guide(0, 4, 8, 4), two],
    [a, { ...b, support: 1 }, two],
    [triangle, { ...triangle, z: 1 }, { ...two, link_edge: 3 }],
    [rail, leg, { ...two, radius: 8.0001 }],
    [a, b, { ...two, radius: -1 }],
    [a, b, { ...two, radius: 0 }],
    [a, b, { ...two, link_edge: 2 }],
    [a, b, { ...two, reference_b: 3 }],
    [a, b, { ...two, reference_c: 1 }],
    [a, b, { ...two, sketch_link: 5 }],
    [a, b, c, { ...three, radius: 1 }],
    [a, b, c, { ...three, reference_c: 1 }],
    [a, b, c, { ...three, target_edge: 0 }],
    [
      triangle,
      feature({ sketch: true, shape: 4, sketch_op: 5, guide_edge: 1, arc_height: -1, reference: 1 }),
      two,
    ],
    [feature({ sketch: true, shape: 1 }), b, two],
  ]) {
    assert.throws(() => cad.build(fs))
    assert.throws(() => cad.resolveSketches(fs))
  }
  for (const bad of [
    { target_edge: 0 },
    { target_edge: 97 },
    { target_edge: 1.5 },
    { link_edge: 0 },
    { sketch_link: 9 },
    { reference_b: 4 },
    { reference_c: 4 },
  ])
    assert.throws(() => saved([a, b, c, { ...three, ...bad }]))
  const doc = saved([a, b, c, { ...three, sketch_link: 3 }])
  assert.throws(() => removeFeature(doc, 1))
  assert.throws(() => removeFeature(doc, 0))
  swapFeatures(doc.features, 0, 1)
  assert.deepEqual(
    [doc.features[3].reference, doc.features[3].reference_b, doc.features[3].reference_c],
    [2, 1, 3],
  )
  check(profile(doc.features), 3, 3, 3)
})

test('tangent line guides and inclined sketch planes preserve their contact frame in world space', () => {
  const bore = feature({ sketch: true, shape: 1, width: 10, x: 0, y: 5 })
  const point = feature({ datum: 3, x: 12, y: 0 })
  for (const reverse of [false, true]) {
    const tangent = feature({ datum: 59, reference: 1, reference_b: 2, reverse })
    for (const [reference, reference_b] of [
      [3, 4],
      [4, 3],
    ]) {
      const fs = saved([
        bore,
        point,
        tangent,
        guide(12, 0, 12, 10),
        { ...two, reference, reference_b },
        feature({ profile: 5, depth: 3 }),
      ]).features
      const [x, y, z] = cad.build(fs)!.analytic!.centroid
      near(x, 10)
      near(y, reverse ? 34 / 7 : 2)
      near(z, 1.5)
    }
  }
  const plane = feature({ datum: 5, dir_x: 1, dir_y: 2, dir_z: -3, x: 4, y: -3, z: 7 })
  const fs = [
    plane,
    { ...guide(0, 0, 18, 0), reference: 1 },
    { ...guide(0, 0, 0, 20), reference: 1 },
    { ...two, reference: 2, reference_b: 3 },
  ]
  check(profile(fs), 2, 2, 2)
  const [x, y, z] = cad.build([...fs, feature({ profile: 4, depth: 3 })])!.analytic!.centroid
  const d = (x - 4 + 2 * (y + 3) - 3 * (z - 7)) / Math.sqrt(14)
  near(d, 1.5)
  near((x - 4) ** 2 + (y + 3) ** 2 + (z - 7) ** 2 - d * d, 8)
})
