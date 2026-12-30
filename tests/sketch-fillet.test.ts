import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const seed = feature({
  name: 'Outline',
  sketch: true,
  shape: 4,
  width: 20,
  length: 10,
  path: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 10 },
    { x: 0, y: 10 },
  ],
})
const round = feature({
  name: 'Corner',
  sketch: true,
  shape: 4,
  sketch_op: 9,
  reference: 1,
  guide_edge: 2,
  radius: 3,
})
const raise = feature({ profile: 2, depth: 5 })
const delta = (r: number) => r * r * (1 - 16 * Math.sin(Math.PI / 64))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const dxf = (row: typeof seed) => new TextDecoder().decode(cad.dxf(row))
const bulge = (text: string) => Number(text.match(/\n42\n([^\n]+)/)?.[1])

test('a sketch fillet trims to tangent points and emits an exact signed DXF bulge', () => {
  const rows = [seed, round, raise]
  const part = cad.build(rows)!
  near(part.volume, (200 - delta(3)) * 5)
  assert.equal(part.topology.euler, 2)
  assert.equal(cad.boundary(part).shells.length, 1)
  assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
  assert(cad.stl(part).length > 84)
  const profile = cad.resolveSketches(rows)[1]
  const path = cad.outline(profile, 0)
  assert.equal(path.length, 36 * 3)
  for (let i = 0; i <= 32; i++) {
    const angle = (i * Math.PI) / 64
    near(path[(i + 1) * 3], 7 + 3 * Math.sin(angle))
    near(path[(i + 1) * 3 + 1], -2 - 3 * Math.cos(angle))
  }
  const text = dxf(profile)
  assert.match(text, /LWPOLYLINE/)
  assert.match(text, /\n90\n5\n70\n1\n/)
  assert.equal(text.match(/\n42\n/g)?.length, 1)
  near(bulge(text), Math.SQRT2 - 1)
  assert.equal(round.path.length, 0)
  assert.equal(round.radius, 3)
  profile.path[8].x += 0.01
  assert.throws(() => dxf(profile), /geometry/)
})

test('the first and last corners follow either winding on a rotated side plane', () => {
  for (const path of [seed.path, seed.path.toReversed()]) {
    for (const guide_edge of [1, 4]) {
      const rows = [
        { ...seed, path, x: 4, y: 2, z: 7, support: 2, angle: 37 },
        { ...round, guide_edge },
        raise,
      ]
      const part = cad.build(rows)!
      near(part.volume, (200 - delta(3)) * 5)
      assert.deepEqual(part.frames.get(1), part.frames.get(0))
      near(bulge(dxf(cad.resolveSketches(rows)[1])), (path === seed.path ? 1 : -1) * (Math.SQRT2 - 1))
    }
  }
})

test('an acute triangle places both tangencies at the radius times the half-turn tangent', () => {
  const triangle = {
    ...seed,
    width: 12,
    length: 9,
    path: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 0, y: 9 },
    ],
  }
  const row = cad.resolveSketches([triangle, { ...round, radius: 2 }])[1]
  const points = cad.outline(row, 0)
  near(points[3], 0)
  near(points[4], -4.5)
  near(points.at(-6)!, 1.2)
  near(points.at(-5)!, -0.9)
  for (let i = 3; i < points.length - 3; i += 3) near(Math.hypot(points[i], points[i + 1] + 2.5), 2)
  near(bulge(dxf(row)), Math.tan(Math.atan2(3, -4) / 4))
})

test('a reentrant fillet adds material and tracks edits, order and suppression', () => {
  const source = {
    ...seed,
    width: 30,
    length: 20,
    path: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 8 },
      { x: 12, y: 8 },
      { x: 12, y: 20 },
      { x: 0, y: 20 },
    ],
  }
  const doc = readProject(
    JSON.stringify({
      ...empty(),
      features: [
        source,
        feature({ datum: 1 }),
        { ...round, guide_edge: 4, radius: 4 },
        { ...raise, profile: 3 },
      ],
    }),
  )
  swapFeatures(doc.features, 0, 1)
  assert.equal(doc.features[2].reference, 2)
  assert.throws(() => removeFeature(doc, 1), /dependent/)
  near(cad.build(doc.features)!.volume, (384 + delta(4)) * 5)
  near(bulge(dxf(cad.resolveSketches(doc.features)[2])), 1 - Math.SQRT2)
  doc.features[1].width = 45
  doc.features[2].radius = 5
  near(cad.build(doc.features)!.volume, (576 + delta(5)) * 5)
  doc.features[1].hidden = true
  assert.equal(cad.build(doc.features), null)
  assert(cad.resolveSketches(doc.features)[2].hidden)
})

test('fillets reject spent edges, invalid guides, nested curves and collisions across a narrow notch', () => {
  for (const patch of [
    { radius: 0 },
    { radius: -1 },
    { radius: 0.009 },
    { radius: 9.999 },
    { radius: 10 },
    { radius: 10001 },
    { guide_edge: 0 },
    { guide_edge: 5 },
    { reference: 2 },
    { sketch_offset: 1 },
    { nx: 2 },
  ])
    assert.throws(() => cad.build([seed, { ...round, ...patch }, raise]), /fillet/i)
  assert.throws(() => cad.resolveSketches([seed, round, { ...round, reference: 2 }]), /fillet/i)
  const notched = {
    ...seed,
    path: [
      ...seed.path.slice(0, 3),
      { x: 19.5, y: 10 },
      { x: 19.5, y: 0.9 },
      { x: 19.4, y: 0.9 },
      { x: 19.4, y: 10 },
      seed.path[3],
    ],
  }
  assert.equal(cad.build([notched]), null)
  assert.throws(() => cad.build([notched, { ...round, radius: 4 }, raise]), /fillet/i)
  assert.ok(cad.build([notched, { ...round, radius: 1 }, raise])!.volume > 0)
  const crowded = {
    ...seed,
    width: 200,
    length: 200,
    path: Array.from({ length: 96 }, (_, i) => ({
      x: Math.cos((i * Math.PI) / 48),
      y: Math.sin((i * Math.PI) / 48),
    })),
  }
  assert.throws(() => cad.resolveSketches([crowded, round]), /fillet/i)
})

test('the minimum radius stays circular in DXF on a large sketch and a 0.01 mm remainder is legal', () => {
  for (const scale of [1, 10]) {
    const rows = [{ ...seed, width: 20 * scale, length: 10 * scale }, { ...round, radius: 0.01 }, raise]
    const profile = cad.resolveSketches(rows)[1]
    const spans = profile.path.length - seed.path.length
    assert(spans >= 4 && spans <= 32 && spans % 2 === 0)
    near(bulge(dxf(profile)), Math.SQRT2 - 1)
    const removed = 0.0001 * (1 - (spans / 2) * Math.sin(Math.PI / (2 * spans)))
    near(cad.build(rows)!.volume, (200 * scale * scale - removed) * 5)
  }
  near(cad.build([seed, { ...round, radius: 9.99 }, raise])!.volume, (200 - delta(9.99)) * 5)
})

test('a crowded sketch reserves the available even chord budget and exports an exact radius', () => {
  const path = [
    ...seed.path.slice(0, 2),
    ...Array.from({ length: 67 }, (_, i) => ({
      x: 10 + 10 * Math.cos((Math.PI * i) / 66),
      y: 10 + 10 * Math.sin((Math.PI * i) / 66),
    })),
  ]
  const rows = [{ ...seed, length: 20, path }, round, raise]
  const profile = cad.resolveSketches(rows)[1]
  assert.equal(profile.path.length, 95)
  near(bulge(dxf(profile)), Math.SQRT2 - 1)
  assert.equal(cad.build(rows)!.topology.euler, 2)
})

test('a repaired corner can drive an editable face relief through trim, extension and fillet', () => {
  const rows = [
    feature({ width: 40, length: 20, depth: 3 }),
    { ...seed, reference: 1, face: 1 },
    feature({ sketch: true, shape: 4, sketch_op: 7, reference: 2, guide_edge: 1, trim_in: 4, trim_out: 3 }),
    feature({ sketch: true, shape: 4, sketch_op: 8, reference: 3, guide_edge: 2 }),
    { ...round, reference: 4 },
    feature({ shell_kind: 10, profiles: [5], depth: 1 }),
  ]
  near(cad.build(rows)!.volume, 2400 + 200 - delta(3))
  rows[4].radius = 1
  rows[5].cut = true
  near(cad.build(rows)!.volume, 2400 - 200 + delta(1))
  rows[2].hidden = true
  const inactive = cad.build(rows)!
  near(inactive.volume, 2400)
  assert(inactive.inactive.has(5))
})
