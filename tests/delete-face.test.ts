import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ name: 'Base', width: 40, length: 30, depth: 8 })
const chamfer = feature({ name: 'Chamfer', dress: 2, reference: 1, edge: 1, bevel: 2 })
const heal = feature({ name: 'Delete face', shell_kind: 14, reference: 2, face: 201 })
const path = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 24 },
  { x: 34, y: 30 },
  { x: 0, y: 30 },
]
const cropped = { ...block, shape: 4, path }
const drop = { ...heal, reference: 1, face: 13 }
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)

test('a removed chamfer extends both neighbors to restore the original watertight block', () => {
  const plan = [block, chamfer, heal]
  near(engine.build(plan.slice(0, 2))!.volume, 9520)
  const part = engine.build(plan)!
  near(part.volume, 9600)
  near(part.area, 3520)
  assert.equal(part.topology.euler, 2)
  assert.equal(part.topology.patches, 6)
  assert.equal(part.topology.shells, 1)
  assert.equal([...part.frames.values()].filter((frame) => frame.face?.owner === 1).length, 0)
  assert.equal(new TextDecoder().decode(engine.step(part)).match(/CLOSED_SHELL/g)?.length, 1)
  assert(engine.stl(part).length > 84)
  const doc = readProject(JSON.stringify({ ...empty(), features: plan }))
  assert.throws(() => removeFeature(doc, 1), /face edits/)
  doc.features[1].bevel = 3
  near(engine.build(doc.features)!.volume, 9600)
  doc.features[2].hidden = true
  near(engine.build(doc.features)!.volume, 9420)
})

test('removing a clipped corner preserves the neighboring supports and subsequent Boolean membership', () => {
  near(engine.build([cropped])!.volume, 9456)
  const part = engine.build([cropped, drop])!
  near(part.volume, 9600)
  assert.equal(part.topology.patches, 6)
  const side = feature({ name: 'Side', sketch: true, reference: 1, face: 12, width: 5, length: 2 })
  const cut = feature({ profile: 3, cut: true, depth: 4 })
  const edited = engine.build([cropped, drop, side, cut])!
  near(edited.frames.get(2)!.origin[1], 0)
  near(edited.volume, 9560)
  assert.equal(edited.topology.shells, 1)
})

test('healing is independent of world axes and leaves other bevels intact', () => {
  const turn = feature({ transform: 1, angle: 42, dir_y: 1, dir_z: 0, x: 21, y: -33, z: 11 })
  near(engine.build([cropped, turn, drop])!.volume, 9600)
  const beveled = { ...block, bevel: 2 }
  const before = engine.build([beveled])!
  const after = engine.build([beveled, { ...heal, reference: 1 }])!
  assert(after.volume > before.volume && after.volume < 9600)
  assert.equal(after.topology.patches, 13)
  assert.equal(after.topology.euler, 2)
  assert.equal(after.topology.shells, 1)
})

test('unbounded extensions, unsupported walls and invalid mixed operations are rejected', () => {
  for (const code of [1, 2, 11, 12, 13, 14])
    assert.throws(() => engine.build([block, { ...drop, face: code }]), /Delete face/)
  const triangle = {
    ...cropped,
    path: [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 0, y: 30 },
    ],
  }
  for (const input of [
    [triangle, { ...drop, face: 12 }],
    [
      { ...block, shape: 1 },
      { ...drop, face: 1 },
    ],
    [block, feature({ cut: true, through: true, width: 2, length: 2 }), { ...drop, face: 1 }],
    [cropped, { ...drop, thickness: 1 }],
    [cropped, { ...drop, cut: true }],
    [cropped, { ...drop, face: 0 }],
    [cropped, { ...drop, face: 999 }],
    [cropped, drop, drop],
  ])
    assert.throws(() => engine.build(input), /Delete face/)
  near(engine.build([cropped, drop])!.volume, 9600)
})

test('a suppressed chamfer deactivates its dependent healing feature', () => {
  const model = engine.build([block, { ...chamfer, hidden: true }, heal])!
  assert(model.inactive.has(2))
  near(model.volume, 9600)
})

test('the surviving walls of a hexagonal prism meet at a new, finite corner', () => {
  const hex = feature({ name: 'Hexagon', shape: 3, width: 20, sides: 6, depth: 8 })
  const part = engine.build([hex, { ...drop, face: 11 }])!
  near(part.volume, 175 * Math.sqrt(3) * 8)
  assert.equal(part.topology.euler, 2)
  assert.equal(part.topology.patches, 7)
})

test('a very shallow taper has a finite apex while the opposite taper leaves an open ray', () => {
  const taper = {
    ...cropped,
    path: [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 39.9, y: 30 },
      { x: 0.1, y: 30 },
    ],
  }
  const part = engine.build([taper, drop])!
  near(part.box.max[1], 5985)
  near(part.volume, 960000)
  const flared = {
    ...cropped,
    path: [
      { x: 0.1, y: 0 },
      { x: 39.9, y: 0 },
      { x: 40, y: 30 },
      { x: 0, y: 30 },
    ],
  }
  assert.throws(() => engine.build([flared, drop]), /Delete face/)
})

test('a previously moved bevel can be removed using its new planar key', () => {
  const offset = feature({ name: 'Move face', shell_kind: 11, reference: 2, face: 201, thickness: 0.5 })
  const plan = [block, chamfer, offset]
  const shifted = engine.build(plan)!
  assert(shifted.volume > 9520 && shifted.volume < 9600)
  const restored = engine.build([...plan, { ...heal, reference: 3, face: 1 }])!
  near(restored.volume, 9600)
  assert.equal(restored.topology.patches, 6)
})
