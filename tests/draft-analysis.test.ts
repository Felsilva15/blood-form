import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ name: 'Block', width: 30, length: 20, depth: 10 })
const sketch = feature({ name: 'Outline', sketch: true, width: 20, length: 20 })
const extrusion = feature({ name: 'Taper', profile: 1, draft: 45, depth: 5 })
const diagonal = feature({ name: 'Pull', datum: 4, dir_x: 1, dir_z: 1 })
const near = (a: number, b: number, tol = 1e-7) => assert(Math.abs(a - b) < tol, a + ' expected ' + b)

test('signed area bands follow the chosen pull, including caps and a zero tolerance', () => {
  const fs = [block]
  const p = cad.build(fs)!
  const before = cad.stl(p)
  for (const [axis, cap] of [
    [0, 200],
    [1, 300],
    [2, 600],
  ]) {
    const r = cad.draftAnalysis(fs, { axis, tolerance: 0 })
    near(r.total, 2200)
    near(r.positive.area, cap)
    near(r.negative.area, cap)
    near(r.neutral.area, 2200 - 2 * cap)
    near(r.positive.minimum, 90)
    near(r.negative.maximum, -90)
    near(r.neutral.minimum, 0)
    near(r.neutral.maximum, 0)
    near(r.positive.percent + r.neutral.percent + r.negative.percent, 100)
    near(r.neutral.percent, (100 * r.neutral.area) / 2200)
    assert.equal(r.positive.facets + r.negative.facets + r.neutral.facets, p.mesh.source.length)
  }
  const z = cad.draftAnalysis(fs)
  assert.deepEqual(z.direction, { x: 0, y: 0, z: 1 })
  near(z.tolerance, 1)
  assert.deepEqual(cad.stl(p), before)
})

test('a taper changes sign when the pull reverses and the tolerance includes both limits', () => {
  const fs = [sketch, extrusion]
  const sides = 300 * Math.SQRT2
  const r = cad.draftAnalysis(fs, { tolerance: 44.999 })
  near(r.total, 500 + sides)
  near(r.positive.area, 100 + sides)
  near(r.negative.area, 400)
  near(r.positive.minimum, 45)
  near(r.positive.maximum, 90)
  assert.equal(r.neutral.facets, 0)
  const flipped = cad.draftAnalysis(fs, { reverse: true })
  near(flipped.positive.area, 400)
  near(flipped.negative.area, 100 + sides)
  near(flipped.negative.minimum, -90)
  near(flipped.negative.maximum, -45)
  for (const reverse of [true, false]) {
    const edge = cad.draftAnalysis(fs, { tolerance: 45, reverse })
    near(edge.neutral.area, sides)
    near(edge.neutral.minimum, reverse ? -45 : 45)
  }
  const updated = cad.draftAnalysis([sketch, { ...extrusion, draft: -45 }])
  near(updated.positive.area, 900)
  near(updated.negative.area, 400 + 500 * Math.SQRT2)
})

test('construction directions use world normals and update after linked edits or changes of sense', () => {
  const r = cad.draftAnalysis([block, diagonal], { reference: 2 })
  near(r.direction.x, Math.SQRT1_2)
  near(r.direction.z, Math.SQRT1_2)
  near(r.positive.area, 800)
  near(r.negative.area, 800)
  near(r.neutral.area, 600)
  near(r.positive.minimum, 45)
  near(r.negative.maximum, -45)
  const point = feature({ name: 'Start', datum: 3 })
  const end = feature({ name: 'End', datum: 3, y: 20 })
  const span = feature({ name: 'Pull', datum: 4, reference: 2, reference_b: 3 })
  const linked = cad.draftAnalysis([block, point, end, span], { reference: 4 })
  near(linked.direction.y, 1)
  near(linked.positive.area, 300)
  const edit = cad.draftAnalysis([block, point, { ...end, x: 8, y: 0 }, { ...span, reverse: true }], {
    reference: 4,
  })
  near(edit.direction.x, -1)
  near(edit.positive.area, 200)
  const transform = feature({ transform: 1, dir_y: 1, dir_z: 0, angle: 37, x: 5, y: 7, z: 3 })
  const turned = cad.draftAnalysis([block, transform], { axis: 2, tolerance: 37 })
  near(turned.positive.area, 600)
  near(turned.negative.area, 600)
  near(turned.neutral.area, 1000)
  near(turned.neutral.maximum, 37)
})
test('bores, hidden features, inner shells and curved walls use the actual final surface', () => {
  const hole = feature({ name: 'Bore', shape: 1, width: 8, cut: true, through: true })
  const fs = [block, hole]
  const cut = cad.draftAnalysis(fs)
  const area = 16 * 64 * Math.sin(Math.PI / 64)
  near(cut.positive.area, 600 - area)
  near(cut.negative.area, 600 - area)
  near(cut.neutral.area, 1000 + 128 * 8 * Math.sin(Math.PI / 128) * 10)
  near(cut.total, cad.build(fs)!.area)
  const restored = cad.draftAnalysis([block, { ...hole, hidden: true }])
  near(restored.total, 2200)
  const cavity = feature({ name: 'Void', width: 10, length: 8, depth: 4, z: 7, cut: true })
  const hollow = cad.draftAnalysis([block, cavity])
  near(hollow.positive.area, 680)
  near(hollow.negative.area, 680)
  near(hollow.neutral.area, 1000 + 36 * 4)
})
test('invalid and inactive inputs cannot silently revert to a default pull', () => {
  for (const options of [
    { axis: 3 },
    { axis: -1 },
    { axis: 1.2 },
    { reference: 1 },
    { axis: 0, reference: 2 },
    { reference: 3 },
    { reference: -1 },
  ])
    assert.throws(() => cad.draftAnalysis([block, diagonal], options))
  for (const tolerance of [-0.01, 90, 180, NaN, Infinity])
    assert.throws(() => cad.draftAnalysis([block], { tolerance }))
  assert.throws(() => cad.draftAnalysis([block, { ...diagonal, hidden: true }], { reference: 2 }))
  assert.throws(() => cad.draftAnalysis([block, feature({ datum: 3 })], { reference: 2 }))
  assert.throws(() => cad.draftAnalysis([block, { ...diagonal, dir_x: 0, dir_z: 0 }], { reference: 2 }))
  assert.throws(() => cad.draftAnalysis([sketch]))
  assert.throws(() => cad.draftAnalysis([{ ...block, hidden: true }]))
  assert.throws(() => cad.draftAnalysis([{ ...block, width: -2 }]))
  near(cad.draftAnalysis([block]).total, 2200)
})
