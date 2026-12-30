import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const point = (x: number, y: number, z: number, support = 0) => feature({ datum: 3, x, y, z, support })
const a = point(1, 2, 3),
  b = point(7, 2, 3),
  c = point(1, 2, 11)
const circle = feature({
  name: 'Three-point circle',
  sketch: true,
  shape: 1,
  sketch_op: 10,
  reference: 1,
  reference_b: 2,
  reference_c: 3,
})
const slot = feature({
  name: 'Two-point slot',
  sketch: true,
  shape: 2,
  sketch_op: 11,
  reference: 1,
  reference_b: 2,
  length: 4,
})
const raise = (profile: number) => feature({ profile, depth: 4 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const vector = (actual: number[], expected: number[]) => expected.forEach((v, i) => near(actual[i], v))
const dxf = (f: typeof slot) => new TextDecoder().decode(cad.dxf(f))
const area = (r: number) => 64 * r * r * Math.sin(Math.PI / 64)

test('a three-point circle defines its own plane, exact DXF radius and analytic cylinder', () => {
  const rows = [a, b, c, circle, raise(4)]
  const part = cad.build(rows)!
  near(part.volume, area(5) * 4)
  near(part.analytic!.volume, 100 * Math.PI)
  vector(part.analytic!.centroid, [4, 0, 7])
  vector(part.frames.get(3)!.normal, [0, -1, 0])
  assert.equal(part.topology.euler, 2)
  assert.match(new TextDecoder().decode(cad.step(part)), /CYLINDRICAL_SURFACE/)
  const profile = cad.resolveSketches(rows)[3]
  vector([profile.x, profile.y, profile.width, profile.length], [3, 4, 10, 10])
  assert.match(dxf(profile), /CIRCLE[\s\S]*\n10\n3\.0\n20\n4\.0\n40\n5\.0\n/)
  assert.equal(profile.reference_b, 0)
  assert.equal(profile.reference_c, 0)
  assert.equal(cad.outline(profile, 0).length, 384)
  assert.equal(circle.reference_c, 3)
})

test('a rotated slot places the round ends on both datum centers and keeps exact DXF arcs', () => {
  for (const support of [0, 1, 2]) {
    const rows = [point(2, -4, 0, support), point(14, 12, 0, support), slot, raise(3)]
    const part = cad.build(rows)!
    near(part.volume, (80 + area(2)) * 4)
    vector(
      part.centroid,
      [
        [8, 4, 2],
        [8, -2, 4],
        [2, 8, 4],
      ][support],
    )
    assert.equal(part.topology.euler, 2)
    assert.equal(cad.boundary(part).shells.length, 1)
    assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
    assert(cad.stl(part).length > 84)
    const profile = cad.resolveSketches(rows)[2]
    vector(
      [profile.x, profile.y, profile.width, profile.length, profile.angle],
      [6, 8, 24, 4, (Math.atan2(16, 12) * 180) / Math.PI],
    )
    const path = cad.outline(profile, 0)
    vector([...path.slice(0, 3)], [13.2, 17.6, 0])
    vector([...path.slice(195, 198)], [-1.2, -1.6, 0])
    const text = dxf(profile)
    assert.match(text, /LWPOLYLINE[\s\S]*\n90\n6\n70\n1\n/)
    const arcs = [...text.matchAll(/\n42\n([^\n]+)/g)]
    assert.equal(arcs.length, 4)
    for (const arc of arcs) near(Number(arc[1]), Math.SQRT2 - 1)
  }
})

test('point edits propagate through reorder, pattern, suppression and reload', () => {
  const pattern = feature({ sketch: true, sketch_op: 4, reference: 4, nx: 2, dx: 25 })
  const doc = readProject(JSON.stringify({ ...empty(), features: [a, b, c, circle, pattern, raise(5)] }))
  const rows = doc.features
  for (let i = 0; i < 3; i++) assert.throws(() => removeFeature(doc, i), /dependent/)
  swapFeatures(rows, 1, 2)
  assert.equal(rows[3].reference_b, 3)
  assert.equal(rows[3].reference_c, 2)
  near(cad.build(rows)!.volume, 8 * area(5))
  rows[1].z = 7
  near(cad.build(rows)!.volume, 8 * area(Math.sqrt(13)))
  rows[1].hidden = true
  assert.equal(cad.build(rows), null)
  assert(cad.resolveSketches(rows)[4].hidden)
  for (const which of [0, 1]) {
    const s = readProject(JSON.stringify({ ...empty(), features: [a, b, slot, raise(3)] })).features
    assert.throws(() => removeFeature({ ...empty(), features: s }, which), /dependent/)
    s[which].hidden = true
    assert.equal(cad.build(s), null)
    assert(cad.resolveSketches(s)[2].hidden)
  }
})

test('degenerate points, missing links, mixed tools and non-planar slot centers fail safely', () => {
  for (const rows of [
    [a, b, { ...circle, reference_c: 3 }],
    [a, b, feature({ datum: 1 }), circle],
    [a, a, c, circle],
    [a, b, point(-1, 2, 3), circle],
    [a, b, c, { ...circle, shape: 0 }],
    [a, b, c, { ...circle, reference_b: 0 }],
    [a, b, c, { ...circle, reference_b: 1 }],
    [a, b, c, { ...circle, reference_c: 0 }],
    [a, c, slot],
    [a, a, slot],
    [a, b, c, { ...slot, reference_c: 3 }],
    [a, b, { ...slot, profile: 1 }],
    [a, b, { ...slot, angle: 23 }],
    [a, b, { ...slot, x: 4 }],
    [a, b, { ...slot, nx: 2 }],
  ]) {
    assert.throws(() => cad.build(rows), /point|triangle|slot/i)
    assert.throws(() => cad.resolveSketches(rows), /point|triangle|slot/i)
  }
})

test('an obtuse triangle puts its center beyond AB and reversing point order reverses the normal', () => {
  const third = point(4, 3, 3)
  const rows = [a, b, third, circle, raise(4)]
  const profile = cad.resolveSketches(rows)[3]
  vector([profile.x, profile.y, profile.width], [3, -4, 10])
  const first = cad.build(rows)!
  vector(first.analytic!.centroid, [4, -2, 5])
  rows[3] = { ...circle, reference_b: 3, reference_c: 2 }
  const flipped = cad.build(rows)!
  vector(flipped.analytic!.centroid, [4, -2, 1])
  near(flipped.volume, first.volume)
})

test('a tilted circle follows an average point and passes its own plane to a downstream hole', () => {
  const rows = [
    a,
    b,
    point(1, 11.6, 15.8),
    feature({ datum: 10, reference: 1, reference_b: 3 }),
    { ...circle, reference_c: 4 },
    raise(5),
    feature({ shape: 1, sketch: true, reference: 5, width: 2, x: 3, y: 4 }),
    feature({ profile: 7, cut: true, through: true }),
  ]
  const part = cad.build(rows)!
  vector(part.frames.get(3)!.origin, [1, 6.8, 9.4])
  vector(part.frames.get(6)!.normal, [0, -0.8, 0.6])
  near(part.volume, (area(5) - area(1)) * 4)
  assert.equal(part.topology.euler, 0)
  rows[2] = point(1, 21.2, 28.6)
  near(cad.build(rows)!.volume, (area(Math.sqrt(73)) - area(1)) * 4)
})

test('foreign edge links are invalid and width errors use dimension diagnostics', () => {
  assert.throws(() => cad.build([a, b, { ...slot, edge: 1 }]), /reference points/)
  assert.throws(
    () => cad.build([a, b, c, { ...circle, extra_edges: [{ reference: 1, edge: 1 }] }]),
    /edge is unavailable/,
  )
  assert.throws(() => cad.build([a, b, point(5, 2, 3.00001), circle]), /10,000/)
  assert.throws(() => cad.resolveSketches([a, b, { ...slot, length: 0 }]), /0.01 mm/)
  assert.throws(() => cad.resolveSketches([a, b, { ...slot, length: 9999 }]), /10,000/)
})

const midpoint = feature({
  name: 'Midpoint rectangle',
  sketch: true,
  sketch_op: 12,
  reference: 1,
  reference_b: 2,
})
const oriented = feature({ ...midpoint, name: 'Three-point rectangle', sketch_op: 13, reference_c: 3 })
const dxfCorners = (row: typeof midpoint) => {
  const text = dxf(row)
  assert.match(text, /\nLWPOLYLINE\n[\s\S]*\n90\n4\n70\n1\n/)
  assert.doesNotMatch(text, /\n42\n/)
  return [...text.matchAll(/^10\n([^\n]+)\n20\n([^\n]+)/gm)].flatMap(([, x, y]) => [Number(x), Number(y)])
}

test('a midpoint rectangle respects either diagonal direction and each principal support', () => {
  for (const support of [0, 1, 2]) {
    const p = point(3, -6, 2, support),
      q = point(-9, 10, 2, support)
    const rows = [p, q, midpoint, raise(3)]
    const part = cad.build(rows)!
    near(part.volume, 768)
    vector(
      part.centroid,
      [
        [-3, 2, 4],
        [-3, -4, 2],
        [4, -3, 2],
      ][support],
    )
    assert.equal(part.topology.euler, 2)
    assert.equal(cad.boundary(part).shells.length, 1)
    assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
    assert(cad.stl(part).length > 84)
    const row = cad.resolveSketches(rows)[2]
    vector([row.x, row.y, row.width, row.length, row.angle], [-6, 8, 12, 16, 0])
    vector(dxfCorners(row), [0, 16, -12, 16, -12, 0, 0, 0])
    vector([...cad.outline(row, 0)], [0, 16, 0, -12, 16, 0, -12, 0, 0, 0, 0, 0])
    const flipped = cad.build([q, p, midpoint, raise(3)])!
    vector(flipped.centroid, part.centroid)
    near(flipped.volume, part.volume)
  }
})

test('three-point rectangle uses the perpendicular height to AB, independent of the station of C', () => {
  for (const end of [point(2.5, 4, 15), point(4, 6, 15), point(-5, -6, 15)]) {
    const rows = [a, point(4, 6, 3), end, oriented, raise(4)]
    const part = cad.build(rows)!
    near(part.volume, 240)
    vector(part.centroid, [4.1, 2.8, 9])
    const support = part.frames.get(3)!
    vector(support.origin, [1, 2, 3])
    vector(support.u, [0.6, 0.8, 0])
    vector(support.v, [0, 0, 1])
    vector(support.normal, [0.8, -0.6, 0])
    assert.equal(part.topology.euler, 2)
    assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
    const row = cad.resolveSketches(rows)[3]
    vector([row.x, row.y, row.width, row.length, row.angle], [2.5, 6, 5, 12, 0])
    vector(dxfCorners(row), [5, 12, 0, 12, 0, 0, 5, 0])
    assert.equal(row.reference_c, 0)
    assert.equal(oriented.reference_c, 3)
  }
})

test('linked rectangles keep their point links through patterning, suppression, reordering and reload', () => {
  const pattern = feature({ sketch: true, sketch_op: 4, reference: 4, nx: 2, dx: 12 })
  const doc = readProject(JSON.stringify({ ...empty(), features: [a, b, c, oriented, pattern, raise(5)] }))
  for (let i = 0; i < 3; i++) assert.throws(() => removeFeature(doc, i), /dependent/)
  swapFeatures(doc.features, 0, 2)
  const rows = doc.features
  assert.equal(rows[3].reference, 3)
  assert.equal(rows[3].reference_c, 1)
  near(cad.build(rows)!.volume, 384)
  rows[0].z = 7
  near(cad.build(rows)!.volume, 192)
  rows[0].hidden = true
  assert.equal(cad.build(rows), null)
  assert(cad.resolveSketches(rows)[4].hidden)
  const base = readProject(
    JSON.stringify({ ...empty(), features: [a, point(6, 10, 3), midpoint, raise(3)] }),
  ).features
  near(cad.build(base)!.volume, 160)
  base[1].y = 8
  near(cad.build(base)!.volume, 120)
  base[0].hidden = true
  assert.equal(cad.build(base), null)
})

test('point rectangles reject flat, undersized and mismatched inputs without accepting stale dimensions', () => {
  const other = point(8, 9, 3)
  for (const rows of [
    [a, b, midpoint],
    [a, point(1, 6, 3), midpoint],
    [a, point(4, 3, 5), midpoint],
    [a, point(1.009, 6, 3), midpoint],
    [a, other, { ...midpoint, shape: 2 }],
    [a, other, { ...midpoint, reference_c: 2 }],
    [a, other, { ...midpoint, radius: 1 }],
    [a, b, c, { ...oriented, reference_c: 0 }],
    [a, b, c, { ...oriented, equal: true }],
    [a, b, point(4, 2, 3), oriented],
    [a, b, point(4, 2.009, 3), oriented],
    [a, b, feature({ datum: 1 }), oriented],
    [a, b, c, { ...oriented, angle: 60 }],
    [a, b, c, { ...oriented, nx: 2 }],
    [a, b, c, { ...oriented, reference_c: 4 }],
  ]) {
    assert.throws(() => cad.build(rows), /reference points|0.01 mm/)
    assert.throws(() => cad.resolveSketches(rows), /reference points|0.01 mm/)
  }
})

test('at the minimum dimension a decimal subtraction must not collapse a rectangle', () => {
  const start = point(0.02, 0.02, 0)
  const diagonal = point(0.03, 0.03, 0)
  for (const rows of [
    [start, diagonal, midpoint],
    [start, point(0.03, 0.02, 0), diagonal, oriented],
  ]) {
    const resolved = cad.resolveSketches(rows).at(-1)!
    assert.equal(resolved.width, 0.01)
    assert.equal(resolved.length, 0.01)
    near(cad.build([...rows, raise(rows.length)])!.volume, 0.0004)
  }
})
