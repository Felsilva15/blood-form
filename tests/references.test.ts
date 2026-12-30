import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const point = (x: number, y: number, z: number) => feature({ datum: 3, x, y, z })
const anchors = [point(3, 5, 7), point(3, 15, 7), point(3, 5, 19)]
const plane = feature({ datum: 6, reference: 1, reference_b: 2, reference_c: 3 })
const solid = [
  feature({ sketch: true, reference: 4, width: 8, length: 4 }),
  feature({ profile: 5, depth: 6 }),
]
function near(actual: number[], expected: number[]) {
  assert.equal(actual.length, expected.length)
  actual.forEach((n, i) => assert.ok(Math.abs(n - expected[i]) < 1e-7, actual + ' differs from ' + expected))
}

test('three linked points orient a sketch, solid and closed STEP export', () => {
  const p = cad.build([...anchors, plane, ...solid])!
  near(p.frames.get(3)!.normal, [1, 0, 0])
  near(p.frames.get(3)!.u, [0, 1, 0])
  near(p.box.min, [3, 1, 5])
  near(p.box.max, [9, 9, 9])
  near([p.volume, p.topology.euler], [192, 2])
  const step = new TextDecoder().decode(cad.step(p))
  assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 1)
  const edges = new Map<string, Set<string>>()
  for (const [, edge, direction] of step.matchAll(/=ORIENTED_EDGE\('[^']*',\*,\*,#(\d+),\.([TF])\./g)) {
    const uses = edges.get(edge) ?? new Set<string>()
    assert(!uses.has(direction))
    uses.add(direction)
    edges.set(edge, uses)
  }
  assert.equal(edges.size, 12)
  for (const uses of edges.values()) assert.equal(uses.size, 2)
  const flipped = cad.build([...anchors, { ...plane, reverse: true }, ...solid])!
  near(flipped.box.min, [-3, 1, 5])
  const tilted = cad.build([anchors[0], anchors[1], point(12, 5, 19), plane, ...solid])!
  near(tilted.frames.get(3)!.normal, [0.8, 0, -0.6])
  near(tilted.centroid, [5.4, 5, 5.2])
})

test('an axis through two points drives a rolled local coordinate system and offset plane', () => {
  const p = cad.build([
    anchors[0],
    anchors[1],
    feature({ datum: 4, reference: 1, reference_b: 2 }),
    feature({ datum: 5, reference: 3, angle: 90, z: 3 }),
    feature({ datum: 1, reference: 4, z: 7 }),
    feature({ sketch: true, reference: 5 }),
    feature({ profile: 6, depth: 8 }),
  ])!
  near(p.frames.get(2)!.normal, [0, 1, 0])
  near(p.frames.get(3)!.u, [0, 0, -1])
  near(p.frames.get(3)!.v, [-1, 0, 0])
  near(p.frames.get(4)!.origin, [3, 15, 7])
  near(p.centroid, [3, 19, 7])
})

test('local direction and origin follow Front even for a parallel X direction', () => {
  const p = cad.build([
    feature({ datum: 5, support: 1, x: 10, y: 20, z: 30, dir_x: 2, dir_z: 0 }),
    feature({ sketch: true, reference: 1 }),
    feature({ profile: 2, depth: 4 }),
  ])!
  const f = p.frames.get(0)!
  near(f.origin, [10, -30, 20])
  near(f.normal, [1, 0, 0])
  near(f.u, [0, 0, 1])
  near(f.v, [0, -1, 0])
  near(p.centroid, [12, -30, 20])
})

test('bad inputs reject forward links, missing anchors, zero direction and collinear points', () => {
  for (const fs of [
    [feature({ datum: 4, dir_z: 0 })],
    [feature({ datum: 5, dir_x: 1e15 })],
    [feature({ datum: 4, reference_b: 2 })],
    [feature({ datum: 6 })],
    [anchors[0], anchors[1], point(3, 20, 7), plane],
    [anchors[0], anchors[0], feature({ datum: 4, reference: 1, reference_b: 2 })],
    [feature({}), anchors[1], anchors[2], plane],
    [anchors[0], feature({ reference_b: 1 })],
  ])
    assert.throws(() => cad.build(fs))
  const p = cad.build([
    anchors[0],
    { ...anchors[1], hidden: true },
    anchors[2],
    plane,
    ...solid,
    feature({}),
  ])!
  assert.deepEqual([...p.inactive], [3, 4, 5])
  near([p.volume], [30 * 20 * 8])
})

test('reference links survive v1 reload, reorder and deletion of unrelated features', () => {
  const doc = readProject(JSON.stringify({ ...empty(), features: [...anchors, plane, ...solid] }))
  swapFeatures(doc.features, 1, 2)
  assert.equal(doc.features[3].reference_b, 3)
  assert.equal(doc.features[3].reference_c, 2)
  assert.throws(() => removeFeature(doc, 2))
  assert.throws(() => removeFeature(doc, 1))
  near(cad.build(doc.features)!.centroid, [6, 5, 7])
  for (const key of ['reference_b', 'reference_c']) {
    const bad = structuredClone(doc)
    Object.assign(bad.features[3], { [key]: 1.5 })
    assert.throws(() => readProject(JSON.stringify(bad)))
  }
})

test('linked body operations follow the reference origin and Z axis on replay', () => {
  const stock = feature({ width: 4, length: 4, depth: 4, x: 6 })
  const pivot = point(1, 2, 3)
  const axis = feature({ datum: 4, reference: 2, dir_x: 1, dir_z: 0 })
  const operations = [stock, pivot, axis]
  const moved = feature({ transform: 1, reference: 3, angle: 90, y: 5 })
  // (6,0,2) about X through (1,2,3) maps to (6,3,1), then translate in world Y.
  near(cad.build([...operations, moved])!.centroid, [6, 8, 1])
  const reflect = feature({ transform: 2, reference: 3 })
  near(cad.build([...operations, reflect])!.centroid, [-4, 0, 2])
  near(cad.build([stock, point(3, 2, 3), axis, reflect])!.centroid, [0, 0, 2])
  const scaled = cad.build([...operations, feature({ transform: 3, reference: 2, factor: 2 })])!
  near(scaled.centroid, [11, -2, 1])
  near([scaled.volume], [512])
  assert.throws(() => cad.build([stock, { ...reflect, reference: 1 }]))
  const doc = { ...empty(), features: [...operations, reflect] }
  assert.throws(() => removeFeature(doc, 2))
  const inactive = cad.build([stock, pivot, { ...axis, hidden: true }, reflect])!
  near(inactive.centroid, [6, 0, 2])
  assert.ok(inactive.inactive.has(3))
})

test('midplanes, two-plane axes and triple intersections track offsets and reversed normals', () => {
  const bases = [
    feature({ datum: 1, z: 12 }),
    feature({ datum: 1, support: 1, z: -6 }),
    feature({ datum: 1, support: 2, z: 3, reverse: true }),
  ]
  const h = [
    ...bases,
    feature({ datum: 7, reference_b: 1 }),
    feature({ datum: 8, reference: 1, reference_b: 2 }),
    feature({ datum: 9, reference: 1, reference_b: 2, reference_c: 3 }),
  ]
  const p = cad.build([...h, feature({})])!
  near(p.frames.get(3)!.origin, [0, 0, 6])
  near(p.frames.get(4)!.normal, [1, 0, 0])
  near(p.frames.get(4)!.origin, [0, 6, 12])
  near(p.frames.get(5)!.origin, [3, 6, 12])
  const q = cad.build([bases[2], feature({ datum: 7, support: 2, reference_b: 1 }), feature({})])!
  near(q.frames.get(1)!.origin, [1.5, 0, 0])
  assert.throws(() => cad.build([feature({ datum: 8 })]))
  assert.throws(() => cad.build([feature({ datum: 7, support_b: 1 })]))
  assert.throws(() => cad.build([feature({ datum: 9, support_b: 1, support_c: 1 })]))
})

test('point averages, planes through axes and perpendicular planes support further sketches', () => {
  const axis = feature({ datum: 4, reference: 1 })
  const p = cad.build([
    ...anchors,
    axis,
    feature({ datum: 10, reference: 1, reference_b: 2, reference_c: 3 }),
    feature({ datum: 11, reference: 4, reference_b: 2 }),
    feature({ datum: 12, reference: 4, reference_b: 3 }),
    feature({ sketch: true, reference: 7 }),
    feature({ profile: 8, depth: 10 }),
  ])!
  near(p.frames.get(4)!.origin, [3, 25 / 3, 11])
  near(p.frames.get(5)!.normal, [-1, 0, 0])
  near(p.frames.get(6)!.origin, [3, 5, 19])
  near(p.frames.get(6)!.normal, [0, 0, 1])
  near(p.centroid, [3, 5, 24])
  assert.throws(() => cad.build([...anchors, axis, feature({ datum: 11, reference: 4, reference_b: 3 })]))
  assert.throws(() => cad.build([...anchors, feature({ datum: 12, reference: 2, reference_b: 3 })]))
})

test('unique line intersections reject skew, coincident or parallel references', () => {
  const axis = feature({ datum: 4, x: 3, y: 2, z: 8, dir_x: 1, dir_z: -1 })
  const other = feature({ datum: 4, x: 11, y: 2 })
  const intersection = feature({ datum: 14, reference: 1, reference_b: 2 })
  const p = cad.build([axis, other, intersection, feature({ datum: 13, reference: 1 }), feature({})])!
  near(p.frames.get(2)!.origin, [11, 2, 0])
  near(p.frames.get(3)!.origin, [11, 2, 0])
  assert.throws(() => cad.build([axis, { ...other, y: 3 }, intersection]))
  assert.throws(() => cad.build([axis, axis, intersection]))
  assert.throws(() => cad.build([other, feature({ datum: 13, reference: 1, support_b: 1 })]))
})

test('an edge axis and vertex or fractional points follow the surviving upper edge', () => {
  const block = feature({ width: 60, length: 30, depth: 10 })
  const axis = feature({ datum: 15, reference: 1, edge: 3 })
  const start = feature({ datum: 16, reference: 1, edge: 3, edge_fraction: 0 })
  const p = cad.build([
    block,
    axis,
    start,
    { ...start, edge_fraction: 0.25 },
    { ...start, edge_fraction: 1 },
  ])!
  near(p.frames.get(1)!.origin, [0, -15, 10])
  near(p.frames.get(1)!.normal, [1, 0, 0])
  near(p.frames.get(2)!.origin, [-30, -15, 10])
  near(p.frames.get(3)!.origin, [-15, -15, 10])
  near(p.frames.get(4)!.origin, [30, -15, 10])
  assert.throws(() => cad.build([block, { ...start, edge_fraction: 1.01 }]))
  assert.equal(cad.build([block, { ...axis, edge: 0 }])!.frames.get(1)!.error, 24)
  const resized = cad.build([{ ...block, width: 10, depth: 8 }, start])!
  near(resized.frames.get(1)!.origin, [-5, -15, 8])
})

test('face-based axes and origins use persistent face keys on every planar side', () => {
  const stock = feature({ x: 3, y: 7, width: 35, length: 15, depth: 8 })
  const input = cad.build([stock])!
  for (const key of new Set(input.mesh.faceKeys)) {
    const plane = input.frames.get(key)!
    for (const datum of [3, 4, 5]) {
      const ref = feature({ datum, reference: 1, face: plane.face!.code })
      const p = cad.build([stock, ref])!
      near(p.frames.get(1)!.origin, plane.origin)
      near(p.frames.get(1)!.normal, plane.normal)
      const raw = { ...empty(), features: [stock, ref] }
      assert.deepEqual(readProject(JSON.stringify(raw)), raw)
    }
  }
})

test('an analytic center, axis and tangent plane follow a rotated cylinder and tapered frustum', () => {
  const barrel = feature({ shape: 1, width: 20, depth: 32, x: 3, y: 6 })
  const move = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 90 })
  const center = feature({ datum: 17, reference: 2 })
  const axis = feature({ datum: 18, reference: 2 })
  const tangent = feature({ datum: 19, reference: 2, angle: 90 })
  const p = cad.build([barrel, move, center, axis, tangent])!
  near(p.frames.get(2)!.origin, [3, -16, 6])
  near(p.frames.get(3)!.normal, [0, -1, 0])
  near(p.frames.get(4)!.origin, [3, -16, 16])
  near(p.frames.get(4)!.normal, [0, 0, 1])
  near([p.analytic!.volume], [3200 * Math.PI])
  const frustum = feature({ shape: 6, width: 20, length: 8, depth: 8 })
  const q = cad.build([frustum, { ...tangent, reference: 1, angle: 0 }])!
  near(q.frames.get(1)!.origin, [7, 0, 4])
  near(q.frames.get(1)!.normal, [0.8, 0, 0.6])
  const ball = feature({ shape: 7, width: 12, z: 3 })
  near(cad.build([ball, { ...center, reference: 1 }])!.frames.get(1)!.origin, [0, 0, 9])
  const circle = feature({ sketch: true, shape: 1, x: 4, y: 9, support: 1 })
  near(cad.build([circle, { ...center, reference: 1 }, feature({})])!.frames.get(1)!.origin, [4, 0, 9])
  assert.throws(() => cad.build([feature({}), { ...tangent, reference: 1 }]))
  assert.throws(() => cad.build([barrel, move, { ...axis, reference: 1 }]))
})

test('a plane can span crossing or parallel axes, but not coincident or skew axes', () => {
  const a = feature({ datum: 4 })
  const b = feature({ datum: 4, x: 5 })
  const plane = feature({ datum: 20, reference: 1, reference_b: 2 })
  const frame = (second: typeof b) => cad.build([a, second, plane, feature({})])!.frames.get(2)!
  near(frame(b).normal, [0, 1, 0])
  near(frame({ ...b, dir_x: 1, dir_z: 0 }).normal, [0, 1, 0])
  assert.throws(() => frame(a))
  assert.throws(() => frame({ ...b, dir_y: 1, dir_z: 0 }))
})
