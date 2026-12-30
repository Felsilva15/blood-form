import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ name: 'Base', width: 60, length: 32, depth: 6 })
const rib = feature({
  name: 'Rib',
  shell_kind: 9,
  reference: 1,
  face: 1,
  length: 40,
  depth: 10,
  thickness: 3,
})
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)

test('a reinforcing rib unites with its support and exposes four stable planar faces', () => {
  const part = engine.build([plate, rib])!
  near(part.volume, 12120)
  near(part.centroid[0], ((-20 / 3) * 600) / 12120)
  near(part.centroid[2], (3 * 11520 + (6 + 10 / 3) * 600) / 12120)
  const surfaces = [...part.frames.values()].filter((f) => f.face?.owner === 1)
  assert.equal(surfaces.length, 4)
  assert.equal(part.topology.shells, 1)
  assert.equal(part.topology.euler, 2)
  assert.equal(part.topology.voids, 0)
  const step = new TextDecoder().decode(engine.step(part))
  assert.equal(step.match(/CLOSED_SHELL/g)?.length, 1)
  assert(engine.stl(part).length > 84)
  const sketch = feature({ sketch: true, reference: 2, face: 1 })
  const slope = engine.build([plate, rib, sketch])!.frames.get(2)!
  assert.equal(slope.error, 0)
  near(slope.normal[0], 1 / Math.sqrt(17))
  near(slope.normal[2], 4 / Math.sqrt(17))
})

test('rib edits persist, follow the source and place the run and offsets in the face plane', () => {
  const doc = readProject(JSON.stringify({ ...empty(), features: [plate, rib] }))
  Object.assign(doc.features[0], { x: 6, y: 12, depth: 12 })
  Object.assign(doc.features[1], { length: 18, depth: 8, thickness: 2, offset_x: 4, offset_y: 7, angle: 90 })
  const model = engine.build(doc.features)!
  near(model.volume, 23184)
  near(model.box.max[2], 20)
  near(model.centroid[0], 6 - (7 * 144) / 23184)
  near(model.centroid[1], 12 + ((4 - 18 / 6) * 144) / 23184)
  doc.features[1].hidden = true
  near(engine.build(doc.features)!.volume, 23040)
})

test('a vertical face, bottom face, oblique run and a patterned support accept ribs', () => {
  const side = engine.build([plate, { ...rib, face: 11 }])!
  near(side.volume, 12120)
  near(side.box.max[1], 26)
  near(engine.build([plate, { ...rib, face: 2 }])!.box.min[2], -10)
  near(engine.build([plate, { ...rib, angle: 30 }])!.volume, 12120)
  const pair = engine.build([
    { ...plate, nx: 2, dx: 80 },
    { ...rib, face: 1001 },
  ])!
  near(pair.volume, 23640)
  near(pair.centroid[0], ((40 - 20 / 3) * 600) / 23640)
  assert.equal(pair.topology.shells, 2)
})

test('the entire base must land on the selected face, including between its four corners', () => {
  const hole = feature({ shape: 1, width: 1, cut: true, through: true, x: 12 })
  assert.throws(() => engine.build([plate, hole, rib]), /Rib/)
  const valid = engine.build([plate, hole, { ...rib, offset_y: 5 }])!
  near(valid.volume, engine.build([plate, hole])!.volume + 600)
  const neighbor = feature({ ...plate, x: 60 })
  assert.throws(() => engine.build([plate, neighbor, { ...rib, offset_x: 30 }]), /Rib/)
  const overhang = feature({ width: 12, length: 12, depth: 2, z: 9 })
  assert.throws(() => engine.build([plate, overhang, rib]), /Rib/)
})

test('bad supports, detached or degenerate ribs, and mixed operations are rejected', () => {
  for (const edit of [
    { face: 0 },
    { reference: 0 },
    { reference: 2 },
    { face: 15 },
    { thickness: 0 },
    { thickness: -1 },
    { thickness: 10001 },
    { length: 0 },
    { depth: -2 },
    { angle: 90 },
    { offset_x: 100 },
    { offset_y: -16 },
    { cut: true },
    { open_face: 1 },
    { nx: 2 },
    { sketch: true },
  ]) {
    assert.throws(() => engine.build([plate, { ...rib, ...edit }]), /Rib/, JSON.stringify(edit))
  }
  assert.throws(
    () =>
      engine.build([
        { ...plate, shape: 1 },
        { ...rib, face: 11 },
      ]),
    /Rib/,
  )
  assert.throws(() => readProject(JSON.stringify({ ...empty(), features: [plate, { ...rib, face: 0 }] })))
  near(engine.build([plate, rib])!.volume, 12120)
})

test('the support cannot be deleted and a suppressed profile leaves the rib inactive', () => {
  const sketch = feature({ ...plate, name: 'Outline', sketch: true })
  const extrude = feature({ name: 'Extrude', profile: 1, depth: 6 })
  const dependent = { ...rib, reference: 2 }
  const backup = feature({ ...plate, x: 100 })
  const doc = { ...empty(), features: [sketch, extrude, dependent, backup] }
  near(engine.build(doc.features)!.volume, 23640)
  doc.features[0].hidden = true
  const hidden = engine.build(doc.features)!
  near(hidden.volume, 11520)
  assert(hidden.inactive.has(2))
  assert.throws(() => removeFeature(doc, 1), /dependent ribs/)
  assert.equal(doc.features.length, 4)
  doc.features[0].hidden = false
  near(engine.build(doc.features)!.volume, 23640)
})

test('the same face key follows a tilt, accepts boundary contact and rejects an overrun', () => {
  const tilted = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 27 })
  const flush = { ...rib, length: 60 }
  near(engine.build([plate, tilted, flush])!.volume, 12420)
  assert.throws(() => engine.build([plate, tilted, { ...flush, length: 60.001 }]), /Rib/)
})

test('a web can reinforce the corner between the plate and an existing upright', () => {
  const wall = feature({ width: 8, length: 32, depth: 12, x: -24, z: 6 })
  const part = engine.build([plate, wall, rib])!
  near(part.volume, 15192)
  assert.equal(part.topology.shells, 1)
  assert.equal(part.topology.euler, 2)
  assert.equal([...part.frames.values()].filter((frame) => frame.face?.owner === 2).length, 3)
  assert.equal(new TextDecoder().decode(engine.step(part)).match(/CLOSED_SHELL/g)?.length, 1)
})
