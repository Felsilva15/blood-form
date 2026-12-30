import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const arch = feature({
  name: 'Arch',
  datum: 23,
  rail: [
    { x: 10, y: 0, z: 15 },
    { x: 20, y: 0, z: 15 },
    { x: 30, y: 0, z: 0 },
  ],
})
const roof = feature({ name: 'Roof', datum: 27, profiles: [1], dir_y: 1, dir_z: 0, depth: 18 })
const wall = feature({ name: 'Wall', shell_kind: 15, reference: 2, thickness: 1.5 })
const near = (a: number, b: number, tol = 1e-6) => assert(Math.abs(a - b) < tol, a + ' vs ' + b)
test('a sheet can be thickened along each local normal, edited and saved with its guide intact', () => {
  const doc = readProject(JSON.stringify({ ...empty(), features: [arch, roof, wall] }))
  assert.throws(() => removeFeature(doc, 1))
  const original = cad.build(doc.features)!
  assert.equal(original.topology.euler, 2)
  assert.equal(original.topology.shells, 1)
  assert(original.mesh.source.every((x) => x === 2))
  assert.match(new TextDecoder().decode(cad.step(original)), /CLOSED_SHELL/)
  assert.match(new TextDecoder().decode(cad.sheetStep(doc.features, 1)), /OPEN_SHELL/)
  assert(cad.stl(original).length > 84)
  // Parallel-curve area between a parabola and its outer offset.
  const arc = 15 * (Math.sqrt(3.25) + Math.asinh(1.5) / 1.5)
  const expected = (d: number) => 18 * (arc * Math.abs(d) + d * Math.abs(d) * Math.atan(1.5))
  near(original.volume / expected(1.5), 1, 0.002)
  const reverse = cad.build([arch, roof, { ...wall, parameters: 'thickness = -3 / 2' }])!
  near(reverse.volume / expected(-1.5), 1, 0.002)
  const flipped = cad.build([arch, roof, feature({ datum: 38, profiles: [2] }), { ...wall, reference: 3 }])!
  near(flipped.volume, reverse.volume)
  doc.features[1].depth = 36
  near(cad.build(doc.features)!.volume, 2 * original.volume)
  doc.features[0].hidden = true
  assert.equal(cad.build(doc.features), null)
})
test('trim loops, normal offset and material operations stay linked', () => {
  const fence = feature({ datum: 1, support: 2, z: 10 })
  const trim = feature({ datum: 34, profiles: [2], reference: 3 })
  const rows = [
    arch,
    roof,
    fence,
    trim,
    feature({ datum: 37, profiles: [4], z: 1 }),
    { ...wall, reference: 5 },
  ]
  const trimmed = cad.build(rows)!
  assert(trimmed.volume > 0 && trimmed.volume < cad.build([arch, roof, wall])!.volume)
  const drilled = cad.build([
    ...rows,
    feature({ width: 2, length: 2, x: 18, y: 9, through: true, cut: true }),
  ])!
  assert(drilled.volume < trimmed.volume)
  assert.equal(drilled.topology.euler, 0)
  const box = feature({ width: 60, length: 50, depth: 60, z: -30, x: 15, y: 9 })
  const cavity = cad.build([arch, roof, box, { ...wall, cut: true }])!
  near(cavity.volume, 60 * 50 * 60 - cad.build([arch, roof, wall])!.volume)
  assert.equal(cavity.topology.voids, 1)
  const common = cad.build([arch, roof, box, { ...wall, intersect: true }])!
  near(common.volume, cad.build([arch, roof, wall])!.volume)
})
test('curved thicken rejects collapsed offsets, an empty interaction and incompatible controls', () => {
  for (const bad of [
    { thickness: 0 },
    { thickness: -11 },
    { cut: true },
    { offset_y: 1 },
    { nx: 2 },
    { reference: 1 },
    { reverse: true },
    { through: true },
    { draft: 5 },
    { reference: 3 },
  ])
    assert.throws(() => cad.build([arch, roof, { ...wall, ...bad }]))
  const far = feature({ x: 120, width: 7, length: 7, depth: 5 })
  assert.throws(() => cad.build([arch, roof, far, { ...wall, cut: true }]))
})
