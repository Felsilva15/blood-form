import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const blank = feature({ name: 'Seat', shape: 1, width: 24, depth: 8 })
const dome = feature({ name: 'Dome 1', shell_kind: 43, reference: 1, face: 1, thickness: 6 })
const sphere = { ...dome, open_face: 1 }
const documentFor = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const near = (actual: number, expected: number, tolerance = 1e-7) =>
  assert(Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected)

function checked(features: Feature[]) {
  const body = cad.build(documentFor(features).features)!
  assert.equal(body.topology.shells, 1)
  assert.equal(body.analytic, null)
  const step = new TextDecoder().decode(cad.step(body))
  assert.match(step, /MANIFOLD_SOLID_BREP/)
  assert.doesNotMatch(step, /NaN|Infinity/)
  assert.equal(cad.stl(body).length, 84 + (50 * body.mesh.triVerts.length) / 3)
  return body
}

test('circular dome height controls shallow, hemispherical and overhanging caps on either end', () => {
  for (const h of [2, 12, 18]) {
    const top = checked([blank, { ...sphere, parameters: 'let rise = ' + h + '\nthickness = rise' }])
    const bottom = checked([blank, { ...sphere, thickness: h, face: 2 }])
    const cap = (Math.PI * h * (3 * 12 ** 2 + h ** 2)) / 6
    const expected = Math.PI * 12 ** 2 * 8 + cap
    near(top.volume / expected, 1, 0.002)
    near(top.volume, bottom.volume)
    near(top.box.max[2], 8 + h)
    near(bottom.box.min[2], -h)
    near(top.centroid[2] + bottom.centroid[2], 8)
    assert.equal(top.topology.euler, 2)
    if (h > 12) assert(top.box.max[0] > 12)
  }
})

test('elliptic and polygonal domes preserve volume under arbitrary rigid transforms and reflections', () => {
  const rotate = feature({ transform: 1, x: 30, y: 7, z: -4, dir_x: 1, dir_y: -3, dir_z: -1, angle: 80 })
  const mirror = feature({ transform: 2, dir_x: 2, dir_y: 3, dir_z: -4 })
  for (const shape of [0, 3, 5]) {
    const stock = { ...blank, shape, sides: 7, length: 14 }
    const first = cad.build([stock, dome])!
    const moved = checked([stock, rotate, mirror, dome])
    near(first.volume, moved.volume)
    near(first.area, moved.area)
    const seat = cad.build([stock])!.volume / stock.depth
    near(first.volume / (seat * (stock.depth + (2 * dome.thickness) / 3)), 1, 0.001)
    assert.equal(moved.topology.euler, 2)
  }
  const wider = checked([{ ...blank, width: 36 }, sphere])
  assert(wider.volume > 2 * checked([blank, sphere]).volume)
})

test('a later through bore traverses the consumed cap without a buried face', () => {
  const solid = checked([blank, dome])
  const cut = checked([blank, dome, feature({ shape: 1, width: 3, through: true, cut: true })])
  const removed = solid.volume - cut.volume
  assert.equal(cut.topology.euler, 0)
  assert(removed > Math.PI * 1.5 ** 2 * 13.8 && removed < Math.PI * 1.5 ** 2 * 14)
  const pair = checked([blank, dome, { ...sphere, face: 2 }])
  assert(pair.volume > solid.volume)
  assert.throws(() => cad.build([blank, dome, sphere]), /exposed convex face/)
})

test('source links survive v1 reload and reject unsupported choices even on a regular polygon', () => {
  const doc = documentFor([blank, sphere])
  assert.throws(() => removeFeature(doc, 0), /dependent face edits/)
  for (const bad of [{ reference: 2 }, { face: 0 }, { open_face: 2 }, { through: true }]) {
    assert.throws(() => documentFor([blank, { ...dome, ...bad }]))
    assert.throws(() => cad.build([blank, { ...dome, ...bad }]))
  }
  for (const bad of [{ thickness: 0 }, { thickness: -1 }, { x: 1 }, { angle: 1 }, { face: 13 }])
    assert.throws(() => cad.build([blank, { ...sphere, ...bad }]))
  for (const shape of [0, 3, 5])
    assert.throws(() => cad.build([{ ...blank, shape, sides: 64, length: 13 }, sphere]), /circular rim/)
  const hidden = cad.build([blank, { ...sphere, hidden: true }])!
  near(hidden.volume, cad.build([blank])!.volume)
  const suppressed = cad.build([blank, { ...blank, hidden: true, x: 36 }, { ...sphere, reference: 2 }])!
  near(suppressed.volume, hidden.volume)
  assert(suppressed.inactive.has(2))
})

test('each patterned seat is distinct and the crown follows later placements', () => {
  const stock = { ...blank, nx: 2, dx: 48 }
  const part = cad.build([stock, { ...dome, face: 1001 }])!
  assert.equal(part.topology.shells, 2)
  assert.equal(part.topology.euler, 4)
  assert(part.centroid[0] > 0)
  const shifted = cad.build([
    stock,
    { ...dome, face: 1001 },
    feature({ transform: 1, x: 35, z: 11, angle: 90 }),
  ])!
  near(shifted.volume, part.volume)
  near(shifted.centroid[0], 35)
  near(shifted.centroid[1], part.centroid[0])
  near(shifted.centroid[2], part.centroid[2] + 11)
})
