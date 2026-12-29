import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { feature } from '../src/project.ts'
import { startEngine, type Part } from '../src/engine.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ width: 12, length: 8, depth: 4, x: 10 })
const hole = feature({ width: 4, length: 2, cut: true, through: true, x: 10 })
const near = (n: number, target: number) => assert.ok(Math.abs(n - target) < 1e-7, n + ' vs ' + target)
const xyz = (p: Part, x: number, y: number, z: number) => p.centroid.forEach((v, i) => near(v, [x, y, z][i]))
test('moving a bored part around a pivot keeps the transformed void and later booleans use the new frame', () => {
  const turn = feature({ transform: 1, pivot_x: 5, angle: 90, x: 10, y: 2, z: 1 })
  const p = cad.build([base, hole, turn])!
  xyz(p, 15, 7, 3)
  near(p.volume, 352)
  assert.equal(p.topology.euler, 0)
  const fill = feature({ x: 15, y: 7, z: 1, width: 2, length: 4, depth: 4 })
  const full = cad.build([base, hole, turn, fill])!
  near(full.volume, 384)
  assert.equal(full.topology.euler, 2)
})
test('mirror across an oblique plane reverses loop winding just once, scales and clones retain volume', () => {
  const mirror = feature({ transform: 2, dir_x: 1, dir_y: -1, dir_z: 0 })
  const p = cad.build([base, hole, mirror])!
  xyz(p, 0, 10, 2)
  near(p.volume, 352)
  assert.equal(cad.boundary(p).shells[0].faces.filter((f) => f.loops.length === 2).length, 2)
  const scaled = cad.build([base, hole, mirror, feature({ transform: 3, factor: 2, pivot_z: 2 })])!
  xyz(scaled, 0, 20, 2)
  near(scaled.volume, 352 * 8)
  const copy = cad.build([base, hole, { ...mirror, keep: true, dir_y: 0 }])!
  assert.equal(copy.topology.shells, 2)
  near(copy.volume, 704)
  assert(cad.step(copy).length > 0)
  assert(cad.stl(copy).length > 84)
})
test('transformed analytic solid keeps its axis, centroid and STEP circles', () => {
  const p = cad.build([
    feature({ shape: 8, width: 20, length: 8, depth: 12 }),
    feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 90 }),
    feature({ transform: 3, factor: 0.5 }),
    feature({ transform: 2, dir_y: 1, dir_z: 0 }),
  ])!
  near(p.analytic!.volume, Math.PI * 126)
  p.analytic!.centroid.forEach((v, i) => near(v, [0, 3, 0][i]))
  assert(new TextDecoder().decode(cad.step(p)).includes('CYLINDRICAL_SURFACE'))
})
test('body copy can merge or cut a transformed duplicate and rejects degenerate transforms', () => {
  const move = feature({ transform: 1, x: 4, keep: true })
  near(cad.build([base, move])!.volume, 512)
  near(cad.build([base, { ...move, cut: true }])!.volume, 128)
  near(cad.build([base, { ...move, intersect: true }])!.volume, 256)
  for (const row of [
    { transform: 3, factor: 0 },
    { transform: 2, dir_z: 0 },
    { transform: 1, angle: 2, dir_z: 0 },
    { transform: 3, factor: -2 },
    { transform: 1, cut: true },
    { transform: 4 },
  ])
    assert.throws(() => cad.build([base, feature(row)]))
  assert.throws(() => cad.build([move]))
})
test('independent compound operands retain cavities and inner openings on either side', () => {
  const a = [base, hole],
    b = [feature({ ...base, x: 16 })]
  near(cad.combine(a, b, 'union').volume, 560)
  near(cad.combine(a, b, 'cut').volume, 176)
  near(cad.combine(a, b, 'intersection').volume, 176)
  near(cad.combine(b, a, 'cut').volume, 208)
  assert.throws(() => cad.combine(a, a, 'cut'), /empty|entire/)
  assert.throws(() => cad.combine(a, [feature({ ...base, x: 50 })], 'intersection'), /empty|entire/)
  assert.throws(() => cad.combine(a, [], 'union'))
  const pocket = feature({ width: 4, length: 2, z: 3, depth: 2, x: 10, cut: true })
  const sub = cad.combine(
    [base],
    [feature({ ...base, width: 8, length: 6, z: 0.5, depth: 3 }), pocket],
    'cut',
  )
  near(sub.volume, 384 - 144 + 16)
  assert.equal(sub.topology.shells, 3)
  assert.equal(sub.topology.voids, 1)
  assert(cad.step(sub).length > 0)
})
