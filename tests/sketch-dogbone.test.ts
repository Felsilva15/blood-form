import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const outline = feature({
  name: 'Pocket',
  sketch: true,
  shape: 4,
  width: 40,
  length: 22,
  path: [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 22 },
    { x: 0, y: 22 },
  ],
})
const dog = feature({ name: 'Dogbone', sketch: true, shape: 4, sketch_op: 14, reference: 1, radius: 3 })
const pad = feature({ profile: 2, depth: 6 })
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const added = (radius: number, spans: number) =>
  radius * radius * ((spans * Math.sin(Math.PI / spans)) / 2 - 1)
const parse = (features: (typeof dog)[]) => readProject(JSON.stringify({ ...empty(), features }))

test('dogbone cuts one semicircle through a numbered vertex in either winding', () => {
  for (const path of [outline.path, outline.path.slice().reverse()])
    for (const guide_edge of [1, 4]) {
      const source = { ...outline, path, angle: 90, x: 37, y: -9, support: 2, z: 4 }
      const f = { ...dog, guide_edge }
      const part = cad.build([source, f, pad])!
      near(part.volume, (40 * 22 + added(3, 64)) * 6)
      assert.equal(part.topology.euler, 2)
      assert.deepEqual(part.frames.get(0), part.frames.get(1))
      const resolved = cad.resolveSketches([source, f])[1]
      assert.equal(resolved.path.length, 68)
      const points = cad.outline(resolved, 0)
      const p = path[guide_edge - 1]
      const index = (guide_edge - 1 + 32) * 3
      near(points[index], 37 - (p.y - 11))
      near(points[index + 1], -9 + p.x - 20)
      const dxf = decode(cad.dxf(resolved))
      assert.match(dxf, /90\n5\n70\n1\n/)
      near(Number(dxf.match(/\n42\n([^\n]+)/)?.[1]), path === outline.path ? 1 : -1)
      assert.equal(decode(cad.svg(resolved)).match(/ A /g)?.length, 1)
    }
})

test('all corners export as closed circle segments through DXF reimport, pattern stations and a cut', () => {
  const stock = feature({ name: 'Stock', width: 72, length: 48, depth: 6 })
  const cut = { ...pad, cut: true, through: true, profile: 3 }
  const rows = [stock, outline, { ...dog, reference: 2 }, cut]
  const volume = (40 * 22 + 4 * added(3, 22)) * 6
  const part = cad.build(rows)!
  near(part.volume, 72 * 48 * 6 - volume)
  assert.equal(part.topology.euler, 0)
  assert.equal(cad.boundary(part).shells.length, 1)
  assert.match(decode(cad.step(part)), /CLOSED_SHELL/)
  assert(cad.stl(part).length > 84)
  const resolved = cad.resolveSketches(rows)[2]
  const data = cad.dxf(resolved)
  const bulges = [...decode(data).matchAll(/\n42\n([^\n]+)/g)]
  assert.equal(bulges.length, 4)
  for (const b of bulges) near(Number(b[1]), 1)
  const recovered = readProject(cad.importDxf(data))
  assert.equal(recovered.features.length, 5)
  near(cad.build([...recovered.features, { ...pad, profile: 5 }])!.volume, volume)
  const pair = [outline, dog, { ...pad, nx: 2, dx: 70 }]
  near(cad.build(pair)!.volume, volume * 2)
  assert.equal(decode(cad.patternSvg(pair)).match(/ A /g)?.length, 8)
  assert.equal(decode(cad.patternDxf(pair)).match(/\n42\n/g)?.length, 8)
})

test('linked dogbone follows radius parameters, reorder, dimensions and source suppression', () => {
  const rectangle = feature({
    sketch: true,
    width: 40,
    length: 8,
    equal: true,
    parameters: 'let diameter = 5',
  })
  const doc = parse([rectangle, { ...dog, parameters: 'radius = diameter / 2' }, pad, feature({ datum: 1 })])
  assert.equal(doc.features[1].sketch_op, 14)
  assert.deepEqual(doc.features[1].path, [])
  near(cad.build(doc.features)!.volume, (40 * 40 + 4 * added(2.5, 22)) * 6)
  swapFeatures(doc.features, 2, 3)
  swapFeatures(doc.features, 1, 2)
  assert.equal(doc.features[3].profile, 3)
  assert.throws(() => removeFeature(doc, 0), /dependent/)
  doc.features[0].width = 25
  doc.features[0].parameters = 'let diameter = 3'
  near(cad.build(doc.features)!.volume, (25 * 25 + 4 * added(1.5, 22)) * 6)
  doc.features[0].hidden = true
  assert.equal(cad.build(doc.features), null)
  assert(cad.resolveSketches(doc.features)[2].hidden)
})

test('a point-defined rectangle can become temporarily inactive and reactivate', () => {
  const rows = [
    feature({ datum: 3 }),
    feature({ datum: 3, x: 40, y: 22 }),
    feature({ sketch: true, sketch_op: 12, reference: 1, reference_b: 2 }),
    { ...dog, reference: 3 },
    { ...pad, profile: 4 },
  ]
  near(cad.build(rows)!.volume, (40 * 22 + 4 * added(3, 22)) * 6)
  rows[0].hidden = true
  assert.equal(cad.build(rows), null)
  const inactive = cad.resolveSketches(rows)[3]
  assert(inactive.hidden)
  assert.throws(() => cad.dxf(inactive))
  assert.throws(() => cad.svg(inactive))
  rows[0].hidden = false
  assert.equal(cad.resolveSketches(rows)[3].path.length, 92)
})

test('dogbone rejects malformed, unsupported and overlapping cuts', () => {
  for (const patch of [
    { radius: 0 },
    { radius: 0.009 },
    { radius: 20 },
    { radius: 7 },
    { guide_edge: 5 },
    { reference: 0 },
    { sketch_offset: 2 },
    { arc_height: 2 },
    { bevel: 1 },
    { nx: 2 },
    { reference: 2 },
    { shape: 0 },
    { reverse: true },
  ]) {
    assert.throws(() => cad.build([outline, { ...dog, ...patch }, pad]))
  }
  for (const f of [
    feature({ shape: 1, sketch: true }),
    feature({ sketch: true, radius: 1 }),
    feature({ shape: 2, sketch: true }),
  ])
    assert.throws(() => cad.build([f, dog]), /dogbone/i)
  assert.throws(() => cad.build([outline, dog, { ...dog, reference: 2 }]))
  assert.throws(() => parse([outline, { ...dog, reference: 2 }]))
  const source = {
    ...outline,
    path: Array.from({ length: 20 }, (_, i) => ({
      x: Math.cos((i * Math.PI) / 10),
      y: Math.sin((i * Math.PI) / 10),
    })),
  }
  assert.throws(() => cad.build([source, { ...dog, radius: 1 }]))
  const solved = cad.resolveSketches([outline, dog])[1]
  solved.path[11].x += 0.01
  assert.throws(() => cad.dxf(solved))
  assert.throws(() => cad.svg(solved))
})
