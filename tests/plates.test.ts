import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { feature } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm),
  q = await startQueries(wasm)
const block = feature({ width: 60, length: 36, depth: 8, z: 1 })
const bore = feature({ shape: 1, width: 6, cut: true, through: true, reference: 1, x: 5, y: 2 })
const disk = { ...block, shape: 1 }
function near(a: number, b: number) {
  assert(Math.abs(a - b) < 1e-8, a + ' vs ' + b)
}
test('drilled rectangular stock exports shared circular trim loops, analytic measures and exact wall distance', () => {
  const doc = [block, bore]
  const p = cad.build(doc)!
  assert(p.analytic)
  near(p.analytic.volume, 8 * (2160 - Math.PI * 9))
  near(p.analytic.area, 2 * (2160 - Math.PI * 9) + 8 * (192 + 6 * Math.PI))
  near(p.analytic.centroid[0], (-5 * Math.PI * 9) / (2160 - Math.PI * 9))
  const step = new TextDecoder().decode(cad.step(p))
  assert.equal(step.match(/=PLANE\(/g)?.length, 6)
  assert.equal(step.match(/=CIRCLE\(/g)?.length, 2)
  assert.equal(step.match(/=FACE_BOUND\(/g)?.length, 2)
  const hits = q.solidPoints(doc, [
    { x: 5.6, y: 2.8, z: 5 },
    { x: 5, y: 2, z: 10 },
    { x: 8.6, y: 6.8, z: 5 },
    { x: -30, y: 2, z: 5 },
  ])
  assert(hits.every((i) => i.analytic))
  for (const [i, s] of [2, Math.sqrt(10), -3, 0].entries()) near(hits[i].signedDistance, s)
  near(hits[0].closest.x, 6.8)
  near(hits[0].closest.y, 4.4)
})
test('a bolt circle and center bore share analytic end faces across repeated assembly occurrences', () => {
  const doc = [disk, { ...bore, x: 0, y: 0, polar: true, nx: 8, dx: 22 }, { ...bore, x: 0, y: 0, width: 16 }]
  const p = cad.build(doc, [
    { x: 0, y: 0, z: 0, angle: 0 },
    { x: 90, y: 5, z: 12, angle: 45 },
  ])!
  assert(p.analytic)
  near(p.analytic.volume, 2 * 8 * Math.PI * (900 - 8 * 9 - 64))
  near(p.analytic.centroid[0], 45)
  near(p.analytic.centroid[2], 11)
  const s = new TextDecoder().decode(cad.step(p))
  assert.equal(s.match(/=CYLINDRICAL_SURFACE\(/g)?.length, 20)
  assert.equal(s.match(/=CLOSED_SHELL\(/g)?.length, 2)
  assert.equal(s.match(/=FACE_BOUND\(/g)?.length, 36)
})
test('overlapping, partial and tangent holes never produce spurious full cylindrical walls', () => {
  for (const row of [
    { ...bore, nx: 2, dx: 4 },
    { ...bore, x: 29 },
    { ...bore, x: 50 },
  ]) {
    assert.equal(cad.build([block, row])!.analytic, null)
  }
  assert.throws(() => cad.build([block, { ...bore, x: 27 }]))
})
test('off-center counterbore has a shared annular shelf and a through pilot', () => {
  const doc = [block, bore, { ...bore, width: 12, through: false, depth: 3 }]
  const p = cad.build(doc)!
  const exact = p.analytic!
  near(exact.volume, 8 * 2160 - Math.PI * (45 + 108))
  near(exact.area, 2 * 2160 + 8 * 192 + Math.PI * (30 + 36 - 18))
  near(exact.centroid[2], (8 * 2160 * 5 - Math.PI * (45 * 3.5 + 108 * 7.5)) / exact.volume)
  const s = new TextDecoder().decode(cad.step(p))
  assert.equal(s.match(/=CYLINDRICAL_SURFACE\(/g)?.length, 2)
  assert.equal(s.match(/=FACE_BOUND\(/g)?.length, 3)
  const hits = q.solidPoints(doc, [
    { x: 9, y: 2, z: 6.5 },
    { x: 9, y: 2, z: 5.5 },
    { x: 5, y: 2, z: 7 },
  ])
  for (const [i, v] of [0.5, -0.5, Math.sqrt(10)].entries()) near(hits[i].signedDistance, v)
})
test('a blind socket retains its floor and roof through reflection, rotation and scaling', () => {
  const doc = [
    block,
    { ...bore, through: false, depth: 3 },
    feature({ transform: 2, dir_y: 1, dir_z: 0 }),
    feature({ transform: 1, angle: 90, dir_x: 1, dir_z: 0 }),
    feature({ transform: 3, factor: 2 }),
  ]
  const p = cad.build(doc)!
  near(p.analytic!.volume, 8 * (8 * 2160 - Math.PI * 27))
  near(p.analytic!.area, 4 * (2 * 2160 + 8 * 192 + Math.PI * 18))
  const s = new TextDecoder().decode(cad.step(p))
  assert.equal(s.match(/=PLANE\(/g)?.length, 7)
  assert.equal(s.match(/=FACE_BOUND\(/g)?.length, 1)
  const hits = q.solidPoints(doc, [
    { x: 10, y: -14, z: -4 },
    { x: 10, y: -10, z: -4 },
    { x: 10, y: -2, z: -4 },
  ])
  for (const [i, v] of [2, -2, 0].entries()) near(hits[i].signedDistance, v)
})
test('a bottom entry is open on the low side only, an enclosed cut stays on the void shell path', () => {
  const row = { ...bore, through: false, reverse: true, reference: 0, z: 1, depth: 3 }
  const h = q.solidPoints(
    [block, row],
    [
      { x: 5, y: 2, z: 3 },
      { x: 5, y: 2, z: 5 },
      { x: 5, y: 2, z: 8 },
    ],
  )
  assert(h.every((x) => x.analytic))
  for (const [i, v] of [1, -1, -1].entries()) near(h[i].signedDistance, v)
  const p = cad.build([block, { ...row, z: 2 }])!
  assert.equal(p.analytic, null)
  assert.equal(p.topology.voids, 1)
})
