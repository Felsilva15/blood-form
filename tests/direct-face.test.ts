import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ name: 'Block', width: 40, length: 24, depth: 8 })
const move = feature({ name: 'Move face', shell_kind: 11, reference: 1, face: 1, thickness: 3 })
const plane = feature({ name: 'Target', datum: 1, z: 14 })
const replace = feature({ name: 'Replace face', shell_kind: 12, reference: 1, face: 1, reference_b: 2 })
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)

test('Move face shifts one support outwards or inwards without introducing step edges', () => {
  for (const amount of [3, -3]) {
    const model = engine.build([block, { ...move, thickness: amount }])!
    near(model.volume, 960 * (8 + amount))
    near(model.box.max[2], 8 + amount)
    assert.equal(model.topology.shells, 1)
    assert.equal(model.topology.euler, 2)
    assert.equal(model.topology.patches, 6)
    assert.equal(new TextDecoder().decode(engine.step(model)).match(/CLOSED_SHELL/g)?.length, 1)
    assert(engine.stl(model).length > 84)
  }
  const side = engine.build([block, { ...move, face: 14 }])!
  near(side.box.max[0], 23)
  near(side.box.min[0], -20)
  near(side.volume, 43 * 24 * 8)
  const bottom = engine.build([block, { ...move, face: 2 }])!
  near(bottom.box.min[2], -3)
  near(bottom.box.max[2], 8)
})

test('local motion follows a rotated face and keeps adjacent supports available for sketches and cuts', () => {
  const turn = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 30 })
  const top = feature({ sketch: true, reference: 3, face: 1, width: 6, length: 4 })
  const side = feature({ sketch: true, reference: 1, face: 11 })
  const model = engine.build([block, turn, move, top, side, feature({ profile: 4, cut: true, depth: 2 })])!
  near(model.volume, 10512)
  near(model.frames.get(3)!.origin[1], -5.5)
  near(model.frames.get(3)!.origin[2], 11 * Math.cos(Math.PI / 6))
  assert.equal(model.frames.get(4)!.error, 0)
})

test('Replace face follows a datum, ignores the datum normal sign and leaves the remaining planes fixed', () => {
  const doc = readProject(JSON.stringify({ ...empty(), features: [block, plane, replace] }))
  near(engine.build(doc.features)!.volume, 13440)
  Object.assign(doc.features[1], { reverse: true, z: 5 })
  near(engine.build(doc.features)!.volume, 4800)
  assert.throws(() => removeFeature(doc, 1))
  assert.throws(() => removeFeature(doc, 0))
  doc.features[2].hidden = true
  near(engine.build(doc.features)!.volume, 7680)
  const shifted = engine.build([block, { ...plane, support: 2, z: 24 }, { ...replace, face: 14 }])!
  near(shifted.box.max[0], 24)
  near(shifted.volume, 8448)
})

test('a tilted replacement trims and extends adjacent walls to the exact target, then supports a second edit', () => {
  const target = feature({ datum: 5, z: 12, dir_y: 1, dir_z: 4 })
  const part = engine.build([block, target, replace])!
  near(part.volume, 11520)
  near(part.box.max[2], 15)
  near(part.frames.get(2)!.normal[1], 1 / Math.sqrt(17))
  near(part.frames.get(2)!.normal[2], 4 / Math.sqrt(17))
  const back = engine.build([
    block,
    target,
    replace,
    { ...move, reference: 3, thickness: -4 / Math.sqrt(17) },
  ])!
  near(back.volume, 10560)
  near(back.box.max[2], 14)
  assert.equal(back.topology.euler, 2)
})

test('unsupported curved, detached, perforated or collapsed faces are rejected without a partial result', () => {
  for (const plan of [
    [block, { ...move, thickness: 0 }],
    [block, { ...move, thickness: -8 }],
    [block, { ...move, thickness: -9 }],
    [block, { ...move, face: 99 }],
    [block, { ...move, cut: true }],
    [block, { ...move, transform: 1 }],
    [{ ...block, shape: 1 }, move],
    [{ ...block, radius: 2 }, move],
    [{ ...block, nx: 2, dx: 60 }, move],
    [block, feature({ shape: 1, width: 4, through: true, cut: true }), move],
    [block, { ...plane, z: 8 }, replace],
    [block, { ...plane, z: -2 }, replace],
    [block, { ...plane, support: 2 }, replace],
    [block, feature({ datum: 3, z: 10 }), replace],
    [block, feature({ datum: 5, z: 3, dir_y: 1, dir_z: 2 }), replace],
    [block, plane, { ...replace, reference_b: 0 }],
    [block, plane, { ...replace, thickness: 1 }],
  ])
    assert.throws(() => engine.build(plan), /face/)
  const doc = readProject(JSON.stringify({ ...empty(), features: [block, move] }))
  near(engine.build(doc.features)!.volume, 10560)
  assert.throws(() => removeFeature(doc, 0))
})

test('a regular prism keeps all walls after motion and sequential edits remain independent', () => {
  const hex = feature({ shape: 3, sides: 6, width: 20, depth: 8 })
  const prism = engine.build([hex, move])!
  near(prism.volume, 150 * Math.sqrt(3) * 11)
  assert.equal(prism.topology.patches, 8)
  const translated = engine.build([block, move, { ...move, face: 2, thickness: -3 }])!
  near(translated.volume, 7680)
  near(translated.box.min[2], 3)
  near(translated.box.max[2], 11)
})

test('a hidden target deactivates the replacement and its dependent face edits', () => {
  const plan = [block, { ...plane, hidden: true }, replace, { ...move, reference: 3 }]
  const inactive = engine.build(plan)!
  near(inactive.volume, 7680)
  assert(inactive.inactive.has(2))
  assert(inactive.inactive.has(3))
  plan[1].hidden = false
  near(engine.build(plan)!.volume, 16320)
})

test('a three-point slope cuts one end down, raises the other and retains a watertight shell', () => {
  const point = (x: number, y: number, z: number) => feature({ datum: 3, x, y, z })
  const plan = [
    block,
    point(-20, -12, 11),
    point(20, -12, 11),
    point(-20, 12, 3),
    feature({ datum: 6, reference: 2, reference_b: 3, reference_c: 4 }),
    { ...replace, reference_b: 5 },
  ]
  const part = engine.build(plan)!
  near(part.volume, 6720)
  near(part.box.max[2], 11)
  assert.equal(part.topology.shells, 1)
  assert.equal(part.topology.euler, 2)
  assert.equal(new TextDecoder().decode(engine.step(part)).match(/CLOSED_SHELL/g)?.length, 1)
})
