import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { feature, readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const wedge = () => readProject(new TextDecoder().decode(gallery.read(458, 3)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('independently bounded curved charts retain volume, area and centroid across STEP and mirror', () => {
  for (const scale of [false, true]) {
    const doc = wedge()
    if (scale)
      doc.features.push(
        feature({ transform: 2, dir_x: 1, dir_z: 0 }),
        feature({ transform: 5, dir_x: 2, dir_y: 1.5, dir_z: 3 }),
      )
    const p = engine.build(readProject(JSON.stringify(doc)).features)!
    const step = engine.step(p)
    const text = new TextDecoder().decode(step)
    assert.equal(text.match(/ADVANCED_FACE\(/g)?.length, 5)
    assert.equal(text.match(/EDGE_CURVE\(/g)?.length, 9)
    const restored = readProject(engine.importStep(step))
    assert.equal(restored.features.filter((f) => f.trim_wires).length, 2)
    const [x, y, z] = scale ? [12, 12, 3] : [6, 8, 1]
    const slope = (6 * z) / x
    const area =
      (x * y) / 2 +
      (x + Math.hypot(x, y)) * 5 * z +
      y * 4 * z +
      (x * y * (Math.hypot(1, slope) + Math.asinh(slope) / slope)) / 4
    for (const part of [p, engine.build(restored.features)!]) {
      assert.equal(part.topology.shells, 1)
      assert.equal(part.topology.euler, 2)
      near(part.analytic!.volume, scale ? 1080 : 120)
      near(part.analytic!.area, area)
      const [cx, cy, cz] = part.analytic!.centroid
      near(cx, scale ? -4.16 : 2.08)
      near(cy, (y * 49) / 150)
      near(cz, z * 2.52)
    }
  }
})

test('complementary oblique trims have matching derivatives and reversed outer loops', () => {
  const roof = wedge().features[1]
  const trim = (vertices: number[][]) =>
    feature({ datum: 34, profiles: [1], trim_wires: [vertices.map(([u, v]) => ({ u, v }))] })
  const rows = [
    roof,
    trim([
      [0, 0],
      [1, 0],
      [0, 1],
    ]),
    trim([
      [0, 1],
      [1, 0],
      [1, 1],
    ]),
  ]
  const r = engine.continuity(rows, 1, 5, 2, 4, true)
  near(r.gap, 0)
  near(r.angle, 0)
  near(r.bend, 0)
  near(engine.continuity(rows, 1, 5, 2, 4).gap, 10)
  assert.throws(() => engine.continuity(rows, 1, 1, 2, 4, true))
  assert.throws(() => engine.continuity(rows, 1, 7, 2, 4, true))
  const frame = trim([
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ])
  frame.trim_wires!.push([
    { u: 0.2, v: 0.2 },
    { u: 0.2, v: 0.7 },
    { u: 0.7, v: 0.2 },
  ])
  const plug = trim([
    [0.2, 0.7],
    [0.2, 0.2],
    [0.7, 0.2],
  ])
  assert.deepEqual(engine.patchWires([roof, frame])[1].wire_sizes, [4, 3])
  const hole = engine.continuity([roof, frame, plug], 1, 8, 2, 4, true)
  near(hole.gap, 0)
  near(hole.angle, 0)
  near(hole.bend, 0)
})

test('reject a roof passing through the floor with every boundary unchanged', () => {
  const doc = wedge()
  const roof = doc.features[1].control_net!
  // H(u,v)=4+6u(1-u)−200uv(1-u-v). Interior H(1/3,1/3)<0.
  roof.v = structuredClone(roof.u)
  roof.points = Array.from({ length: 9 }, (_, n) => {
    const i = n % 3,
      j = Math.floor(n / 3)
    return {
      x: 3 * i,
      y: 4 * j,
      z: [4, 7, 4][i] - 200 * ((i * j) / 4 - (i === 2 ? j / 2 : 0) - (j === 2 ? i / 2 : 0)),
    }
  })
  assert.equal(engine.patchWires(doc.features.slice(0, 6)).length, 6)
  assert.throws(() => engine.build(doc.features), /patch|shell/i)
})

test('trim links survive project storage while incompatible plane fields, loop crossings and cracks fail closed', () => {
  const doc = wedge()
  const saved = readProject(JSON.stringify(doc))
  assert.deepEqual(saved.features[2].trim_wires, doc.features[2].trim_wires)
  for (const patch of [{ reference: 1 }, { reverse: true }, { support: 1 }]) {
    const edited = wedge()
    Object.assign(edited.features[2], patch)
    assert.throws(() => readProject(JSON.stringify(edited)))
    assert.throws(() => engine.build(edited.features))
  }
  const bad = wedge()
  bad.features[2].trim_wires![0].splice(1, 0, { u: 1, v: 1 })
  assert.throws(() => engine.build(bad.features))
  doc.features[1].control_net!.points[1].z += 0.01
  assert.throws(() => engine.build(doc.features), /seam/)
  near(engine.build(saved.features)!.analytic!.volume, 120)
})

const canopy = () => readProject(new TextDecoder().decode(gallery.read(459, 3)))

test('joined panels retain one curved support and one opening across order changes and editable STEP round trips', () => {
  const doc = canopy()
  for (const ids of [
    [2, 3],
    [3, 2],
  ]) {
    doc.features[3].profiles = ids
    const saved = readProject(JSON.stringify(doc))
    const rows = saved.features
    assert.equal(engine.build(rows), null)
    assert.deepEqual(engine.patchWires(rows)[3].wire_sizes, [4, 4])
    const step = engine.sheetStep(rows, 3)
    const roundtrip = readProject(engine.importStep(step))
    assert.equal(roundtrip.features.length, 1)
    assert.deepEqual(
      roundtrip.features[0].trim_wires?.map((w) => w.length),
      [4, 4],
    )
    near(roundtrip.features[0].control_net!.points[1].z, 6)
  }
  const off = canopy()
  off.features[1].hidden = true
  assert.deepEqual(
    engine.patchWires(off.features).map((w) => w.index),
    [0, 2],
  )
})

test('Join rejects disjoint, overlapping and noncoincident net edits', () => {
  const panel = (left: number, right: number) =>
    feature({
      datum: 34,
      profiles: [1],
      trim_wires: [
        [
          { u: left, v: 0 },
          { u: right, v: 0 },
          { u: right, v: 1 },
          { u: left, v: 1 },
        ],
      ],
    })
  const rows = canopy().features
  rows[1] = panel(0, 0.5)
  for (const left of [0.499, 0.501, 0]) {
    rows[2] = panel(left, 1)
    assert.throws(() => engine.build(rows), /adjacent trims/)
  }
  rows[2] = panel(0.5, 1)
  assert.deepEqual(engine.patchWires(rows)[3].wire_sizes, [4])
  rows.splice(2, 0, { ...rows[0], z: 0.001 })
  rows[3].profiles = [3]
  rows[4].profiles = [2, 4]
  assert.throws(() => engine.build(rows), /adjacent trims/)
})
