import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const anchor = (x: number, y: number, z = 0) => feature({ datum: 3, x, y, z })
const profile = (reference: number, alongY = false) =>
  feature({
    datum: 23,
    reference,
    rail: [1, 2, 3].map((i) => ({ x: alongY ? 0 : i * 10, y: alongY ? i * 10 : 0, z: 0 })),
  })
const side = feature({ datum: 27, profiles: [2], dir_x: 0, dir_y: 0, dir_z: 1, depth: 20 })
const template = [
  anchor(10, 0),
  profile(1),
  anchor(10, 30),
  profile(3),
  profile(1, true),
  anchor(40, 0),
  profile(6, true),
  feature({ datum: 4 }),
]
const same = (actual: number[], goal: number[]) => {
  assert.equal(actual.length, goal.length)
  goal.forEach((v, i) => assert(Math.abs(actual[i] - v) < 1e-6, actual + ' vs ' + goal))
}
function verify(fs: Feature[], corner: number[], mid: number[]) {
  assert.equal(cad.build(fs), null)
  const [sheet] = cad.patchWires(fs)
  assert.equal(sheet.index, fs.length - 1)
  assert.equal(sheet.traces.length, 10)
  same(sheet.traces[0].slice(0, 3), [10, 0, 0])
  same(sheet.traces[4].slice(-3), corner)
  same(sheet.traces[2].slice(36, 39), mid)
  const step = new TextDecoder().decode(cad.sheetStep(fs, fs.length - 1))
  assert.equal(step.match(/=OPEN_SHELL\(/g)?.length, 1)
  assert.equal(step.match(/=EDGE_CURVE\(/g)?.length, 4)
  assert.equal(step.match(/=ADVANCED_FACE\(/g)?.length, 1)
  assert.doesNotMatch(step, /CLOSED_SHELL|NaN|Infinity/)
  assert.match(step, /B_SPLINE_SURFACE/)
  const restored = readProject(JSON.stringify({ ...empty(), features: fs })).features
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), JSON.parse(JSON.stringify(fs)))
  assert.deepEqual(cad.patchWires(restored), [sheet])
}
test('surface extrusion follows the normalized direction and signed distance without adding solid mass', () => {
  verify([...template, side], [40, 0, 20], [25, 0, 10])
  verify([...template, { ...side, dir_z: 0, dir_y: -3, reverse: true }], [40, 20, 0], [25, 10, 0])
})
test('ruled sections, translating sweep and four-sided fill reproduce boundary coordinates', () => {
  for (const f of [
    feature({ datum: 28, profiles: [2, 4] }),
    feature({ datum: 29, profiles: [2, 5] }),
    feature({ datum: 31, profiles: [2, 4, 5, 7] }),
  ])
    verify([...template, f], [40, 30, 0], [25, 15, 0])
})
test('a quarter revolution keeps exact rational weights and follows a linked axis', () => {
  const fs = [...template, feature({ datum: 30, profiles: [2], reference: 8, turn_degrees: 90 })]
  verify(fs, [0, 40, 0], [25 / Math.SQRT2, 25 / Math.SQRT2, 0])
  assert.match(new TextDecoder().decode(cad.sheetStep(fs, 8)), /RATIONAL_B_SPLINE_SURFACE/)
})
test('loft surface interpolates every station and restores dependencies on reload', () => {
  const fs = [...template, anchor(10, 15, 8), profile(9), feature({ datum: 32, profiles: [2, 10, 4] })]
  verify(fs, [40, 30, 0], [25, 15, 8])
  const doc = readProject(JSON.stringify({ ...empty(), features: fs }))
  assert.throws(() => removeFeature(doc, 9))
  swapFeatures(doc.features, 9, 8)
  assert.throws(() => cad.build(doc.features))
  swapFeatures(doc.features, 9, 8)
  doc.features[8].hidden = true
  assert.equal(cad.build(doc.features), null)
  assert.deepEqual(cad.patchWires(doc.features), [])
  assert.throws(() => cad.sheetStep(doc.features, 10))
})
test('collapsed surfaces, crossing rails, invalid axes and forward links fail closed', () => {
  for (const f of [
    { ...side, profiles: [10] },
    { ...side, profiles: [8] },
    { ...side, dir_z: 0 },
    { ...side, dir_x: 1, dir_z: 0 },
    feature({ datum: 28, profiles: [2, 2] }),
    feature({ datum: 29, profiles: [2, 4] }),
    feature({ datum: 30, profiles: [2], reference: 1, turn_degrees: 90 }),
    feature({ datum: 30, profiles: [2], reference: 8, turn_degrees: 360 }),
    feature({ datum: 31, profiles: [2, 4, 7, 5] }),
    feature({ datum: 32, profiles: [2] }),
  ])
    assert.throws(() => cad.build([...template, f]))
})

test('curve mesh interpolates all six cubic guides, including the two interior arches', () => {
  function arch(ref: number, alongY: boolean, a: number, b: number) {
    const f = profile(ref, alongY)
    f.rail[0].z = a
    f.rail[1].z = b
    return f
  }
  const rows = [...template, anchor(10, 15), arch(9, false, 12, 4), anchor(25, 0), arch(11, true, 6, 10)]
  const link = feature({ datum: 33, profiles: [2, 10, 4, 5, 12, 7] })
  const fs = [...rows, link]
  verify(fs, [40, 30, 0], [25, 15, 6])
  const { traces } = cad.patchWires(fs)[0]
  const weight = (t: number) => 4 * t * (1 - t)
  const rise = (t: number, a: number, b: number) => 3 * t * (1 - t) * ((1 - t) * a + t * b)
  for (let line = 0; line < 10; line++) {
    for (let i = 0; i <= 24; i++) {
      const u = line < 5 ? i / 24 : (line - 5) / 4
      const v = line < 5 ? line / 4 : i / 24
      const z = rise(u, 12, 4) * weight(v) + rise(v, 6, 10) * weight(u) - 6 * weight(u) * weight(v)
      same(traces[line].slice(3 * i, 3 * i + 3), [10 + 30 * u, 30 * v, z])
    }
  }
  assert.throws(() => cad.build([...rows, { ...link, profiles: [2, 10, 4, 5, 7, 12] }]))
  assert.throws(() => cad.build([...rows, { ...link, profiles: [2, 10, 4, 5, 7] }]))
  rows[11] = arch(11, true, 6, 10.01)
  assert.throws(() => cad.build([...rows, link]))
  assert.throws(() => cad.sheetStep([...rows, link], 12))
})

test('Trim sheet keeps one side of the actual surface and follows a moved cutting plane', () => {
  const arch = profile(1)
  arch.rail[0].z = arch.rail[1].z = 12
  const stock = [template[0], arch, feature({ datum: 27, profiles: [2], dir_y: 1, dir_z: 0, depth: 16 })]
  const stop = feature({ datum: 1, support: 2, z: 20 })
  const trim = feature({ datum: 34, profiles: [3], reference: 4 })
  for (const [z, reverse, lo, hi] of [
    [20, false, 20, 40],
    [20, true, 10, 20],
    [33, false, 33, 40],
  ] as const) {
    const fs = [...stock, { ...stop, z }, { ...trim, reverse }]
    const project = readProject(JSON.stringify({ ...empty(), features: fs }))
    assert.equal(cad.build(project.features), null)
    const wires = cad.patchWires(project.features)
    assert.equal(wires.length, 2)
    const points = wires[1].traces.flat()
    const xs = points.filter((_, i) => i % 3 === 0)
    same([Math.min(...xs), Math.max(...xs)], [lo, hi])
    for (let i = 0; i < points.length; i += 3) {
      const t = (points[i] - 10) / 30
      same([points[i + 2]], [36 * t * (1 - t)])
    }
    const step = new TextDecoder().decode(cad.sheetStep(fs, 4))
    assert.match(step, /B_SPLINE_SURFACE/)
    assert.equal(step.match(/=EDGE_CURVE\(/g)?.length, 4)
    assert.equal(step.match(/=OPEN_SHELL\(/g)?.length, 1)
    assert.throws(() => removeFeature(project, 2))
  }
  for (const z of [5, 10, 40, 45]) assert.throws(() => cad.build([...stock, { ...stop, z }, trim]))
  const off = [...stock, { ...stop, hidden: true }, trim]
  assert.equal(cad.build(off), null)
  assert.equal(cad.patchWires(off).length, 1)
  assert.throws(() => cad.sheetStep(off, 4))
  assert.throws(() => cad.build([...stock, stop, { ...trim, profiles: [2] }]))
  assert.throws(() => cad.build([...stock, stop, { ...trim, reference: 1 }]))
})
