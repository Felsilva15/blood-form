import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number) => ({ x, y, z: 0 })
const stock = feature({ name: 'Plate', width: 60, length: 40, depth: 5 })
const seat = feature({ name: 'Seat', datum: 1, z: 5 })
const line = feature({ name: 'Rail', datum: 39, reference: 2, rail: [p(-20, 0), p(20, 0)] })
const post = { ...line, name: 'Post', rail: [p(0, -15), p(0, 15)] }
const web = feature({ name: 'Web', shell_kind: 47, profiles: [3], thickness: 2, depth: 10 })
const reopen = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
function measure(rows: Feature[], volume: number) {
  const part = cad.build(rows)!
  assert(Math.abs(part.volume - volume) < 1e-6, `${part.volume} != ${volume}`)
  assert.equal(part.topology.euler, 2)
  assert(cad.stl(part).length > 84)
  assert.match(new TextDecoder().decode(cad.step(part)), /=CLOSED_SHELL\(/)
  return part
}
test('web keeps the guide list, setback expressions, crossed volumes and target through edits', () => {
  const target = feature({ name: 'Height', datum: 3, x: 7, z: 15 })
  const wall = {
    ...web,
    profiles: [3, 4],
    reference_b: 5,
    parameters: 'let gauge = 3\nthickness = gauge\noffset_x = gauge-1',
  }
  const doc = reopen([stock, seat, line, post, target, wall])
  const rows = doc.features
  const area = (38 + 28) * 3 - 9
  measure(rows, 12000 + area * 10)
  assert.throws(() => removeFeature(doc, 2), /webs/)
  assert.throws(() => removeFeature(doc, 4), /construction/)
  swapFeatures(rows, 2, 4)
  assert.deepEqual(rows[5].profiles, [5, 4])
  assert.equal(rows[5].reference_b, 3)
  rows[2].z += 5
  measure(reopen(rows).features, 12000 + area * 15)
  for (const i of [1, 2, 3, 4, 5]) {
    rows[i].hidden = true
    measure(rows, 12000)
    rows[i].hidden = false
  }
  rows[3].rail = [p(0, -10), p(0, 10)]
  measure(rows, 12000 + (area - 30) * 15)
  rows[5].parameters = 'depth = 5'
  assert.throws(() => cad.build(rows))
})
test('web one-sided draft and plane-normal depth are independent of guide direction and transformation', () => {
  const lift = feature({ name: 'Crown', datum: 1, z: 17 })
  const move = feature({ transform: 1, x: -4, y: 9, z: 4, angle: 47, dir_x: 0.5, dir_y: 1, dir_z: 0.3 })
  for (const open_face of [0, 1, 2])
    for (const reverse of [true, false])
      for (const draft of [-5, 5]) {
        const rail = { ...line, reference: 3, reverse, rail: [p(-16, -12), p(16, 12)] }
        const wall = {
          ...web,
          profiles: [4],
          open_face,
          draft,
          thickness: 4,
          reference_b: 2,
          offset_x: -1,
          offset_y: 3,
        }
        const v = 12000 + 12 * 38 * (4 - (open_face === 0 ? 12 : 6) * Math.tan((draft * Math.PI) / 180))
        measure(reopen([stock, seat, lift, rail, wall, move]).features, v)
      }
})
test('web follows linked points and offset lines, and allows one guide to attach through a crossing', () => {
  const point = (x: number) => feature({ datum: 3, x, z: 5 })
  const offset = feature({ datum: 52, z: 3, reference: 5 })
  const rows = [
    stock,
    seat,
    point(-20),
    point(20),
    { ...line, profiles: [3, 4], rail: [] },
    offset,
    { ...web, profiles: [6] },
  ]
  measure(reopen(rows).features, 12800)
  rows[2].x = -10
  measure(rows, 12600)
  const arm = { ...post, rail: [p(35, -10), p(35, 10)] }
  const spine = { ...line, rail: [p(-10, 0), p(40, 0)] }
  for (const profiles of [
    [3, 4],
    [4, 3],
  ])
    measure([stock, seat, arm, spine, { ...web, profiles }], 12000 + 10 * (70 * 2 - 4))
  assert.throws(() => cad.build([stock, seat, arm, web]))
})
test('web rejects bad references, unsupported curves, mixed modes, coplanarity errors and collisions', () => {
  for (const row of [
    { profiles: [] },
    { profiles: [3, 3] },
    { profiles: [2] },
    { profiles: [4] },
    { reference_b: 3 },
    { open_face: 3 },
    { cut: true },
    { nx: 2 },
    { through: true },
  ]) {
    const invalid = [stock, seat, line, { ...web, ...row, hidden: true }]
    assert.throws(() => reopen(invalid))
    assert.throws(() => cad.build(invalid))
  }
  const arc = { ...line, datum: 40, rail: [p(5, 0), p(0, 5), p(-5, 0)] }
  assert.throws(() => cad.build([stock, seat, arc, web]))
  assert.throws(() => reopen([stock, seat, arc, web]))
  for (const patch of [
    { draft: 10 },
    { depth: 0 },
    { thickness: 0 },
    { offset_x: 30, offset_y: 12 },
    { offset_x: 1e5 },
    { offset_y: 1e5 },
    { draft: 31 },
  ])
    assert.throws(() => cad.build([stock, seat, line, { ...web, ...patch }]))
  const lattice = { ...web, profiles: [3, 4] }
  assert.throws(() => cad.build([stock, seat, line, { ...post, reference: 0 }, lattice]))
  assert.throws(() => cad.build([stock, seat, line, line, lattice]))
  assert.throws(() => cad.build([stock, seat, line, { ...seat, support: 1 }, { ...web, reference_b: 4 }]))
  assert.throws(() => cad.build([stock, seat, line, { ...web, reference_b: 2 }]))
  const narrow = { ...line, rail: [p(0, 0), p(20, 0), p(20, 1), p(0, 1)] }
  assert.throws(() => cad.build([stock, seat, narrow, web]))
})
test('web accepts all three tangent lines and tilted supports but never an offset of an arc', () => {
  const source = feature({ sketch: true, reference: 2, shape: 1, width: 12 })
  const point = feature({ datum: 3, x: 10, z: 5 })
  const wall = { ...web, profiles: [5] }
  measure(
    reopen([stock, seat, source, point, feature({ datum: 59, reference: 3, reference_b: 4 }), wall]).features,
    12160,
  )
  measure(
    reopen([
      stock,
      seat,
      source,
      { ...source, x: 20 },
      feature({ datum: 60, reference: 3, reference_b: 4 }),
      wall,
    ]).features,
    12400,
  )
  measure(
    reopen([stock, seat, source, point, feature({ datum: 61, reference: 3, length: 10 }), wall]).features,
    12200,
  )
  const tilted = feature({ datum: 5, z: 4, dir_x: 0, dir_y: 0.6, dir_z: 0.8 })
  const rows = [stock, tilted, { ...line, rail: [p(-12, 0), p(12, 0)] }, web]
  measure(reopen(rows).features, 12000 + 24 * 2 * (10 - 1 / 0.8))
  const arc = { ...line, datum: 40, rail: [p(5, 0), p(0, 5), p(-5, 0)] }
  const invalid = [stock, seat, arc, feature({ datum: 52, z: 1, reference: 3 }), { ...web, profiles: [4] }]
  assert.throws(() => reopen(invalid))
  assert.throws(() => cad.build(invalid))
})
