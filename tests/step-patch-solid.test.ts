import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { feature, readProject, removeFeature } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const read = (step: Uint8Array) => readProject(engine.importStep(step))
const text = (id: number) => new TextDecoder().decode(gallery.read(id, 1))
const parse = (s: string) => read(new TextEncoder().encode(s))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
function same(before: Part, after: Part) {
  assert.equal(before.topology.shells, after.topology.shells)
  assert.equal(before.topology.euler, after.topology.euler)
  const a = before.analytic!,
    b = after.analytic!
  near(a.area, b.area)
  near(a.volume, b.volume)
  a.centroid.forEach((v, i) => near(v, b.centroid[i]))
}

test('STEP patch solids retain every support and wire across face order, save and re-export', () => {
  const volumes = [300, 180, 120 * Math.PI, 135, 158, 240]
  for (const [index, volume] of volumes.entries()) {
    const src = text(171 + index)
    const normal = engine.build(parse(src).features)!
    near(normal.analytic!.volume, volume)
    const shuffled = src.replace(
      /(CLOSED_SHELL\('',\()([#\d,]+)/,
      (_, start, list) => start + list.split(',').reverse().join(','),
    )
    const imported = parse(shuffled)
    const doc = readProject(JSON.stringify(imported))
    const { features } = doc
    assert.equal(features.at(-1)?.shell_kind, 16)
    assert.deepEqual(
      features.at(-1)?.profiles,
      features.slice(0, -1).map((_, i) => i + 1),
    )
    for (const f of features.slice(0, -1)) assert.ok(f.datum === 54 && f.control_net)
    if (index === 3 || index === 4) assert.equal(features.filter((f) => f.trim_wires?.length === 2).length, 2)
    if (index === 2 || index === 5) assert.ok(features.some((f) => f.control_net?.weights?.length))
    const part = engine.build(features)!
    same(normal, part)
    const out = engine.step(part)
    assert.match(new TextDecoder().decode(out), /B_SPLINE_SURFACE/)
    same(normal, engine.build(read(out).features)!)
    assert.throws(() => removeFeature(doc, 0))
  }
})

test('a valid interior pole edit changes volume while gaps, bad trims and detached seams are refused', () => {
  const doc = read(gallery.read(171, 1))
  const roof = doc.features.find((f) => f.control_net?.points.length === 9)!.control_net!
  roof.points[4].z += 3
  const edited = engine.build(readProject(JSON.stringify(doc)).features)!
  // The middle quadratic basis function integrates to one third on each axis.
  near(edited.analytic!.volume, 300 + (3 * 60) / 9)
  same(edited, engine.build(read(engine.step(edited)).features)!)
  roof.points[1].z += 1
  assert.throws(() => engine.build(doc.features))

  const frame = read(gallery.read(174, 1))
  const trimmed = frame.features.filter((f) => f.trim_wires?.length)
  trimmed[0].trim_wires![1][0].u += 0.05
  assert.throws(() => engine.build(frame.features))
  const split = read(gallery.read(175, 1))
  split.features[1].x += 0.1
  assert.throws(() => engine.build(split.features))
  const hidden = read(gallery.read(173, 1))
  hidden.features[1].hidden = true
  assert.equal(engine.build(hidden.features), null)
})

test('whole-body transformations retain analytic surfaces and assemblies keep local frames', () => {
  for (const id of [171, 174, 175, 176]) {
    const base = read(gallery.read(id, 1)).features
    const p = engine.build(base)!
    const mapped = engine.build([
      ...base,
      feature({ transform: 2, dir_x: 1, dir_z: 0 }),
      feature({ transform: 5, dir_x: 2, dir_y: 1.5, dir_z: 3 }),
      feature({ transform: 1, x: 14, y: 3, z: 4, angle: 27 }),
    ])!
    near(mapped.analytic!.volume, 9 * p.analytic!.volume)
    same(mapped, engine.build(read(engine.step(mapped)).features)!)
    const poses = [
      { x: 16, y: 3, z: -2, angle: 17, angle_x: 21 },
      { x: -54, y: -7, z: 13, angle: 42, angle_y: -41 },
    ]
    const a = engine.build(base, poses)!
    const b = read(engine.step(a))
    assert.equal(b.components?.length, 2)
    for (const part of b.components!)
      engine.build(part.features)!.analytic!.centroid.forEach((v) => near(v, 0))
    same(a, engine.build(b.features, b.instances, b.components, b.material)!)
  }
})

test('STEP rejects an altered elevated seam, duplicate-edge substitution or missing trim', () => {
  const block = text(171),
    frame = text(174)
  for (const [src, bad] of [
    [block, block.replace('5.0,0.0,4.0', '5.0,0.0,4.25')],
    [
      block,
      block
        .replace(/(#\d+=EDGE_CURVE\([^;]+;)/, (_, s) => s + s.replace(/^#\d+=/, '#501='))
        .replace(/(ORIENTED_EDGE\('',\*,\*,)#\d+/, (_, s) => s + '#501'),
    ],
    [block, block.replace(/(ADVANCED_FACE\('',\(#\d+\),#\d+,)\.F\./, (_, s) => s + '.T.')],
    [frame, frame.replace('5.0,0.0,5.0', '5.0,0.0,5.1')],
    [frame, frame.replace(/(ADVANCED_FACE\('',\(#\d+),#\d+\)/, (_, s) => s + ')')],
    [frame, frame.replace('0.0,0.0,-1.0', '0.0,0.1,-1.0')],
  ]) {
    assert.notEqual(src, bad)
    assert.throws(() => parse(bad))
  }
})
