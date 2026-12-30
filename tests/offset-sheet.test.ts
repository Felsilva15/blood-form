import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const arch = feature({
  name: 'Arch',
  datum: 23,
  rail: [
    { x: 10, y: 0, z: 15 },
    { x: 20, y: 0, z: 15 },
    { x: 30, y: 0, z: 0 },
  ],
})
const panel = feature({ name: 'Panel', datum: 27, profiles: [1], dir_y: 1, dir_z: 0, depth: 18 })
const stock = [arch, panel]
const offset = (ref: number, z = 3) => feature({ name: 'Offset', datum: 37, profiles: [ref], z })
const flip = (ref: number) => feature({ name: 'Reverse', datum: 38, profiles: [ref] })
const file = (features: Feature[]) => JSON.stringify({ ...empty(), features })
const step = (fs: Feature[]) => new TextDecoder().decode(cad.sheetStep(fs, fs.length - 1))
function openFace(fs: Feature[]) {
  const text = step(fs)
  assert.equal(text.match(/=OPEN_SHELL\(/g)?.length, 1)
  assert.equal(text.match(/=ADVANCED_FACE\(/g)?.length, 1)
  assert.equal(text.match(/=EDGE_CURVE\(/g)?.length, 4)
  assert.match(text, /B_SPLINE_SURFACE/)
  assert.doesNotMatch(text, /CLOSED_SHELL|NaN|Infinity/)
}
function crown(fs: Feature[]) {
  return cad.patchWires(fs).at(-1)!.traces[2][38]
}

test('linked normal offset follows a curved guide, signed parameters and history remapping', () => {
  const f = { ...offset(2), parameters: 'z = 2 + 1' }
  const fs = [...stock, f, flip(3)]
  const doc = readProject(file(fs))
  assert.equal(cad.build(doc.features), null)
  const wires = cad.patchWires(doc.features)
  assert.deepEqual(
    wires.map((row) => row.index),
    [1, 2, 3],
  )
  for (let i = 0; i <= 24; i++) {
    const t = i / 24,
      slope = 3 * t - 1.5,
      d = 3 / Math.hypot(1, slope)
    const pt = wires[1].traces[2].slice(3 * i, 3 * i + 3)
    assert(Math.hypot(pt[0] - 30 * t - slope * d, pt[1] - 9, pt[2] - 45 * t * (1 - t) - d) < 0.003)
    const swapped = wires[2].traces[7].slice(3 * i, 3 * i + 3)
    assert(Math.hypot(...swapped.map((x, j) => x - pt[j])) < 1e-10)
  }
  assert.throws(() => removeFeature(doc, 1))
  assert.throws(() => removeFeature(doc, 2))
  swapFeatures(doc.features, 1, 2)
  assert.throws(() => cad.build(doc.features))
  swapFeatures(doc.features, 1, 2)
  doc.features[2].parameters = 'z = -2'
  assert(Math.abs(crown(doc.features) - 9.25) < 1e-9)
  for (const p of doc.features[0].rail.slice(0, 2)) p.z = 8
  assert(Math.abs(crown(doc.features) - 4) < 1e-9)
  openFace(doc.features)
  doc.features[1].hidden = true
  assert.equal(cad.build(doc.features), null)
  assert.deepEqual(cad.patchWires(doc.features), [])
  assert.throws(() => step(doc.features))
  doc.features[1].hidden = false
  assert(Math.abs(crown(doc.features) - 4) < 1e-9)
})

test('flipped rational sheets retain exact weights and change the sign of later offsets', () => {
  const cylinder = [
    feature({ datum: 3, x: 10 }),
    feature({ datum: 23, reference: 1, rail: [5, 10, 15].map((z) => ({ x: 0, y: 0, z })) }),
    feature({ datum: 4 }),
    feature({ datum: 30, profiles: [2], reference: 3, turn_degrees: 270 }),
  ]
  assert.match(step([...cylinder, flip(4)]), /RATIONAL_B_SPLINE_SURFACE/)
  for (const reverse of [false, true]) {
    const fs = reverse ? [...cylinder, flip(4), offset(5)] : [...cylinder, offset(4)]
    assert.match(step(fs), /RATIONAL_B_SPLINE_SURFACE/)
    const row = cad.patchWires(fs).at(-1)!
    for (const line of row.traces)
      for (let j = 0; j < line.length; j += 3)
        assert(Math.abs(Math.hypot(line[j], line[j + 1]) - (reverse ? 13 : 7)) < 1e-9)
    openFace(fs)
  }
  assert.throws(() => cad.build([...cylinder, offset(4, 10)]))
  const again = [...stock, offset(2), offset(3, -2)]
  assert(Math.abs(crown(again) - 12.25) < 0.003)
  openFace(again)
})

test('a carried UV trim and a new plane cut have distinct boundaries and survive STEP export', () => {
  const fence = feature({ datum: 1, support: 2, z: 10 })
  const trim = (n: number) => feature({ datum: 34, profiles: [n], reference: n + 1 })
  const cropped = [...stock, fence, trim(2)]
  const lowX = (rows: Feature[]) =>
    Math.min(
      ...cad
        .patchWires(rows)
        .at(-1)!
        .traces.flat()
        .filter((_, i) => i % 3 === 0),
    )
  const cases = [
    { rows: [...cropped, offset(4)], lo: 10 - 3 / Math.sqrt(5) },
    { rows: [...cropped, flip(4), offset(5)], lo: 10 + 3 / Math.sqrt(5) },
    { rows: [...stock, offset(2), fence, trim(3)], lo: 10 },
    { rows: [...stock, flip(2), fence, trim(3)], lo: 10 },
  ]
  for (const { rows, lo } of cases) {
    const doc = readProject(file(rows))
    assert(Math.abs(lowX(doc.features) - lo) < 0.003)
    openFace(doc.features)
  }
  assert.throws(() => cad.build([...cropped, flip(4), fence, trim(5)]))
})

test('malformed links, unsupported combinations and collapsed offset sheets are rejected', () => {
  for (const bad of [
    { ...offset(1), hidden: true },
    offset(3),
    { ...flip(2), profiles: [1, 2] },
    { ...flip(2), z: 1 },
    { ...offset(2), reverse: true },
    { ...flip(2), reference: 1 },
  ]) {
    assert.throws(() => readProject(file([...stock, bad])))
    assert.throws(() => cad.build([...stock, bad]))
  }
  for (const z of [0, 0.001, -10, -12, 10001]) {
    const fs = [...stock, offset(2, z)]
    assert.throws(() => cad.build(fs))
    assert.throws(() => step(fs))
  }
  const hook = feature({
    datum: 23,
    rail: [
      { x: -9, y: 20, z: 0 },
      { x: 11, y: 20, z: 0 },
      { x: 2, y: 0, z: 0 },
    ],
  })
  const bend = [hook, feature({ datum: 27, profiles: [1], depth: 12 })]
  assert.equal(cad.build(bend), null)
  assert.throws(() => cad.build([...bend, offset(2, 1.3)]))
})
