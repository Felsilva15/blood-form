import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ name: 'Core', width: 48, length: 30, depth: 4 })
const windowCut = feature({ name: 'Slot', width: 8, length: 12, x: 8, through: true, cut: true })
const top = { reference: 1, face: 1 },
  bottom = { reference: 1, face: 2 }
const mid = feature({ name: 'Web', datum: 63, opening_faces: [top] })
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

function checkSheet(fs: Feature[], loops: number) {
  const saved = doc(fs).features
  const sheet = cad.sheetStep(saved, saved.length - 1)
  const text = new TextDecoder().decode(sheet)
  assert.equal(text.match(/=OPEN_SHELL\(/g)?.length, 1)
  assert.equal(text.match(/=ADVANCED_FACE\(/g)?.length, 1)
  assert.equal(text.match(/=EDGE_LOOP\(/g)?.length, loops)
  assert.doesNotMatch(text, /CLOSED_SHELL|NaN|Infinity/)
  const copy = readProject(cad.importStep(sheet)).features
  assert.equal(cad.build(copy), null)
  assert.equal(cad.patchWires(copy).length, 1)
  const second = new TextDecoder().decode(cad.sheetStep(copy, copy.length - 1))
  assert.equal(second.match(/=EDGE_LOOP\(/g)?.length, loops)
  return cad.patchWires(saved).at(-1)!
}

test('solid midsurface retains its source and follows parameter changes on a rotated plate', () => {
  const tilt = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 30, x: 3, y: 6, z: 8 })
  for (const d of [4, 7.5]) {
    const stock = { ...plate, angle: 23, parameters: 'let g = ' + d + '\ndepth = g' }
    for (const reverse of [false, true]) {
      const rows = [stock, tilt, { ...mid, reverse }]
      const model = cad.build(rows)!
      near(model.volume, 48 * 30 * d)
      assert.deepEqual(model.topology, cad.build([stock, tilt])!.topology)
      const probe = cad.curvature(rows, 2, 0.5, 0.5)
      near(probe.point.x, 3)
      near(probe.point.y, 6 - d / 4)
      near(probe.point.z, 8 + (Math.sqrt(3) * d) / 4)
      near(probe.axis.y, reverse ? 0.5 : -0.5)
      near(probe.axis.z, ((reverse ? -1 : 1) * Math.sqrt(3)) / 2)
      near(probe.k1, 0)
      near(probe.k2, 0)
      assert.equal(checkSheet(rows, 1).trimmed, false)
    }
  }
})

test('holes, concave notches and reversed normals survive STEP without adding material', () => {
  const skin = { ...mid, opening_faces: [bottom, top] }
  const notch = { ...windowCut, x: -24 }
  const rows = [plate, windowCut, notch, skin]
  const sheet = checkSheet(rows, 2)
  assert(sheet.trimmed)
  for (const trace of sheet.traces) for (let i = 2; i < trace.length; i += 3) near(trace[i], 2)
  const model = cad.build(rows)!
  near(model.volume, (48 * 30 - 8 * 12 - 4 * 12) * 4)
  assert.equal(model.topology.euler, 0)
  assert.throws(() => cad.curvature(rows, 3, 1 / 3, 0.5), /retained/)
  const reversed = feature({ name: 'Reverse normals', datum: 38, profiles: [4] })
  const flipped = checkSheet([...rows, reversed], 2)
  assert.equal(flipped.index, 4)
  const clear = feature({ datum: 49, profiles: [4] })
  assert.equal(checkSheet([...rows, clear], 1).trimmed, false)
  const offset = feature({ name: 'Offset', datum: 37, profiles: [4], z: 3 })
  const outer = checkSheet([...rows, offset], 2)
  for (const trace of outer.traces) for (let i = 2; i < trace.length; i += 3) near(trace[i], -1)
  assert.equal(checkSheet([plate, { ...windowCut, shape: 1 }, skin], 2).trimmed, true)
})

test('paired side walls and through cuts follow reference numbering, movement and suppression', () => {
  const pair = {
    ...mid,
    opening_faces: [
      { ...top, face: 11 },
      { ...top, face: 13 },
    ],
  }
  const extra = feature({ datum: 1, z: 9 })
  const rows = doc([plate, extra, pair])
  swapFeatures(rows.features, 0, 1)
  const restored = doc(rows.features)
  assert.deepEqual(restored.features[2].opening_faces, [
    { reference: 2, face: 11 },
    { reference: 2, face: 13 },
  ])
  assert.throws(() => removeFeature(restored, 1), /dependent midsurfaces/)
  removeFeature(restored, 0)
  assert.deepEqual(restored.features[1].opening_faces, pair.opening_faces)
  const surface = checkSheet(restored.features, 1)
  for (const trace of surface.traces) for (let i = 1; i < trace.length; i += 3) near(trace[i], 0)
  const later = feature({ name: 'Reverse normals', datum: 38, profiles: [2] })
  assert.deepEqual(cad.patchWires([{ ...plate, hidden: true }, pair, later]), [])
  const hidden = cad.build([plate, { ...pair, hidden: true }, later])!
  near(hidden.volume, 48 * 30 * 4)
  assert.deepEqual([...hidden.inactive], [2])
  const after = [plate, mid, feature({ shell_kind: 15, reference: 2, thickness: 5 })]
  near(cad.build(doc(after).features)!.volume, 48 * 30 * 7)
})

test('stale or conflicting support choices and unsupported thickness changes fail closed', () => {
  for (const opening_faces of [
    undefined,
    [],
    [top, top],
    [top, bottom, { reference: 1, face: 11 }],
    [{ reference: 0, face: 1 }],
    [{ reference: 2, face: 1 }],
    [{ reference: 1, face: 64000 }],
  ]) {
    const bad = { ...mid, opening_faces, hidden: true }
    assert.throws(() => doc([plate, bad]))
    assert.throws(() => cad.build([plate, bad]))
  }
  for (const source of [feature({ datum: 1 }), feature({ sketch: true })]) {
    assert.throws(() => doc([source, mid]))
    assert.throws(() => cad.build([source, mid]))
  }
  for (const fs of [
    [plate, { ...mid, opening_faces: [top, { ...top, face: 12 }] }],
    [plate, { ...mid, opening_faces: [{ ...top, face: 20 }] }],
    [plate, { ...windowCut, through: false, z: 4, depth: 2 }, mid],
    [plate, { ...plate, x: 70 }, mid],
    [{ ...plate, bevel: 0.4 }, mid],
    [plate, { ...windowCut, shape: 1, nx: 2, x: 0, dx: 16 }, mid],
    [
      { ...plate, sketch: true },
      feature({ profile: 1, depth: 4, draft: 5 }),
      { ...mid, opening_faces: [{ reference: 2, face: 1 }] },
    ],
  ])
    assert.throws(() => cad.build(fs), /constant-thickness/)
})
