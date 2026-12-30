import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
import { feature, empty, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const stock = feature({ name: 'Housing', width: 40, length: 30, depth: 16 })
const drill = (params: Partial<Feature> = {}) =>
  feature({
    name: 'Bore',
    shell_kind: 25,
    reference: 1,
    face: 1,
    cut: true,
    through: true,
    width: 4,
    length: 8,
    open_face: 1,
    thickness: 2,
    ...params,
  })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const factor = 64 * Math.sin(Math.PI / 64)
test('a through counterbore follows the selected side, keeps the annular floor and exports exact walls', () => {
  for (const [face, depth] of [
    [1, 16],
    [2, 16],
    [11, 30],
    [12, 40],
    [13, 30],
    [14, 40],
  ]) {
    const doc = readProject(
      JSON.stringify({ ...empty(), features: [stock, drill({ face, offset_x: 1, offset_y: 2 })] }),
    )
    assert.throws(() => removeFeature(doc, 0))
    const part = cad.build(doc.features)!
    const removed = 4 * depth + 12 * 2
    near(part.volume, 19200 - removed * factor)
    near(part.analytic!.volume, 19200 - removed * Math.PI)
    assert.equal(part.topology.euler, 0)
    assert(part.mesh.source.includes(1))
    assert.match(new TextDecoder().decode(cad.step(part)), /CYLINDRICAL_SURFACE/)
    const mirror = cad.build([...doc.features, feature({ transform: 2 })])!
    near(mirror.analytic!.volume, part.analytic!.volume)
  }
})
test('a countersink uses the included angle and preserves total blind depth', () => {
  for (const through of [true, false])
    for (const angle of [60, 82, 90, 120]) {
      const h = 2 / Math.tan((angle * Math.PI) / 360)
      const part = cad.build([
        stock,
        drill({ open_face: 2, thickness: 0, angle, depth: 9, face: 12, through }),
      ])!
      near(part.volume, 19200 - factor * (4 * ((through ? 40 : 9) - h) + (h * (16 + 8 + 4)) / 3))
      const depth = through ? 40 : 9
      near(part.analytic!.volume, 19200 - Math.PI * (4 * (depth - h) + (28 * h) / 3))
      near(
        part.analytic!.area,
        2 * (40 * 30 + 40 * 16 + 30 * 16) +
          Math.PI * (4 * (depth - h) + 6 * Math.hypot(2, h) - 16 + (through ? -4 : 4)),
      )
      assert.match(new TextDecoder().decode(cad.step(part)), /CONICAL_SURFACE/)
      assert.equal(part.topology.euler, through ? 0 : 2)
      assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
    }
})
test('diameter, depth and placement are driven dimensions and mixed holes stay in the same plate', () => {
  const pilot = drill({ open_face: 0, thickness: 0, parameters: 'let d = 6\nwidth = d\noffset_x = -d' })
  const bore = drill({
    parameters: 'offset_x = d\nwidth = d\nlength = d + 4\nthickness = 3\ndepth = 12',
    through: false,
  })
  const rows = [stock, pilot, bore]
  near(cad.build(rows)!.analytic!.volume, 19200 - Math.PI * (9 * (16 + 12) + 3 * (25 - 9)))
  const turned = cad.build([
    stock,
    feature({ transform: 1, dir_y: 1, dir_z: 0, angle: 37 }),
    drill({ face: 12 }),
  ])!
  near(turned.volume, 19200 - factor * (4 * 40 + 12 * 2))
  const suppressed = cad.build([stock, { ...pilot, hidden: true }])!
  near(suppressed.volume, 19200)
})
test('the whole mouth and seat must fit the supporting material', () => {
  for (const bad of [
    { reference: 0 },
    { face: 0 },
    { face: 8 },
    { cut: false },
    { width: 9 },
    { thickness: 0 },
    { thickness: 16 },
    { offset_y: 13 },
    { nx: 2 },
    { through: false, depth: 1 },
    { through: false, depth: 18 },
    { open_face: 2, angle: 0, thickness: 0 },
    { open_face: 2, angle: 180, thickness: 0 },
  ])
    assert.throws(() => cad.build([stock, drill(bad)]))
  const small = feature({ shape: 1, width: 1, cut: true, through: true, x: 3 })
  assert.throws(() => cad.build([stock, small, drill()]))
})

test('conical seats share a contact ring with the bore and scale with the blank', async () => {
  const q = await startQueries(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
  for (const face of [1, 2]) {
    const rows = [stock, drill({ open_face: 2, angle: 90, thickness: 0, face })]
    const z = face === 1 ? 15 : 1
    const [skin, air, metal] = q.solidPoints(
      rows,
      [3, 2.8, 3.2].map((x) => ({ x, y: 0, z })),
    )
    assert(skin.analytic)
    near(skin.signedDistance, 0)
    near(air.signedDistance, Math.SQRT2 / 10)
    near(metal.signedDistance, -Math.SQRT2 / 10)
    const scaled = cad.build([...rows, feature({ transform: 3, factor: 2 })])!
    near(scaled.analytic!.volume, 8 * cad.build(rows)!.analytic!.volume)
    const step = new TextDecoder().decode(cad.step(scaled))
    assert.equal(step.split('=CONICAL_SURFACE(').length - 1, 1)
    assert.equal(step.split('=CIRCLE(').length - 1, 3)
  }
})

test('drilling on a blind floor follows suppression and restoration of the original stock', () => {
  const blind = drill({ open_face: 0, thickness: 0, through: false, width: 8, depth: 6 })
  const pilot = drill({ open_face: 0, thickness: 0, reference: 2 })
  const rows = [{ ...stock }, blind, pilot]
  const before = cad.build(rows)!
  assert.equal(before.topology.euler, 0)
  rows[0].hidden = true
  assert.equal(cad.build(rows), null)
  rows[0].hidden = false
  near(cad.build(rows)!.volume, before.volume)
  assert.throws(() => cad.build([...rows.slice(0, 2), { ...pilot, face: 2 }]))
})

test('a drill on a thickened plate follows suppression of its source sketch', () => {
  const rows = [
    feature({ sketch: true, width: 20, length: 30 }),
    feature({ datum: 21, reference: 1 }),
    feature({ shell_kind: 15, reference: 2, thickness: 20 }),
    drill({ open_face: 0, thickness: 0, reference: 3, through: false, width: 8, depth: 6 }),
  ]
  const before = cad.build(rows)!
  assert.ok(before.volume < 12000)
  rows[0].hidden = true
  assert.equal(cad.build(rows), null)
  rows[0].hidden = false
  near(cad.build(rows)!.volume, before.volume)
})
