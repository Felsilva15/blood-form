import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { feature, empty, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const part = feature({ width: 12, length: 8, depth: 6, x: 2, y: 4 })
const side = feature({ transform: 4, support_b: 2 })
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-7, x + ' vs ' + y)
const center = (actual: number[], target: number[]) => target.forEach((v, i) => near(actual[i], v))
test('align carries all three basis directions to a destination, then applies target-local offsets and twist', () => {
  const placed = cad.build([part, side])!
  center(placed.centroid, [3, 2, 4])
  const spin = { ...side, angle: 90, x: 1, y: 3, z: 5 }
  center(cad.build([part, spin])!.centroid, [8, -3, 5])
  const back = feature({ transform: 4, support: 2 })
  center(cad.build([part, side, back])!.centroid, [2, 4, 3])
  const cut = feature({ width: 2, length: 2, x: 3, y: 2, through: true, cut: true })
  near(cad.build([part, side, cut])!.volume, 544)
})
test('alignment tracks two datum frames through project reading, edits, suppression and driven dimensions', () => {
  const source = feature({ datum: 1, z: 3 }),
    target = feature({ datum: 1, support: 1, z: 8 })
  const link = feature({ transform: 4, reference: 2, reference_b: 3, parameters: 'z = 2' })
  const doc = readProject(JSON.stringify({ ...empty(), features: [part, source, target, link] }))
  center(cad.build(doc.features)!.centroid, [2, -10, 4])
  doc.features[2].z = 15
  center(cad.build(doc.features)!.centroid, [2, -17, 4])
  for (const i of [1, 2]) {
    doc.features[i].hidden = true
    const inactive = cad.build(doc.features)!
    assert(inactive.inactive.has(3))
    center(inactive.centroid, [2, 4, 3])
    doc.features[i].hidden = false
  }
  for (const bad of [
    { reference: 1 },
    { reference_b: 4 },
    { reference_b: 2 },
    { support_b: 2 },
    { pivot_x: 1 },
    { factor: 2 },
  ])
    assert.throws(() => cad.build([part, source, target, { ...link, ...bad }]))
})
test('aligned profile and drilled plate keep exact transformed axes, mass and STEP generators', () => {
  const cylinder = feature({ shape: 1, width: 8, depth: 8 })
  const target = feature({ datum: 1, support: 2, z: 5 })
  const align = feature({ transform: 4, reference_b: 2 })
  const rows = [
    [cylinder, target, align],
    [feature({ width: 30, length: 20, depth: 8 }), target, { ...cylinder, through: true, cut: true }, align],
  ]
  for (const [i, fs] of rows.entries()) {
    const p = cad.build(fs)!
    assert(p.analytic)
    center(p.analytic.centroid, [9, 0, 0])
    near(p.analytic.volume, i ? (600 - 16 * Math.PI) * 8 : 128 * Math.PI)
    assert.match(new TextDecoder().decode(cad.step(p)), /CYLINDRICAL_SURFACE/)
  }
})
