import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const box = feature({ width: 20, length: 16, depth: 12 })
const blend = feature({ dress: 1, reference: 1, edge: 201, radius: 2, end_radius: 4 })
const chamfer = feature({ dress: 2, reference: 1, edge: 1, bevel: 2, second_bevel: 5 })
const near = (a: number, b: number, eps = 1e-7) => assert(Math.abs(a - b) < eps, a + ' vs ' + b)
test('variable-radius fillet interpolates both endpoints of an upright and a horizontal edge', () => {
  const quarter = 1 - 16 * Math.sin(Math.PI / 64)
  for (const [edge, length] of [
    [201, 12],
    [1, 20],
    [102, 16],
  ]) {
    const p = cad.build([box, { ...blend, edge }])!
    near(p.volume, 3840 - (quarter * length * (4 + 8 + 16)) / 3)
    assert.equal(p.topology.euler, 2)
    assert(cad.step(p).length > 0)
    assert(cad.stl(p).length > 84)
  }
})
test('unequal chamfer uses both lengths on adjacent planes and preserves exact volume', () => {
  const p = cad.build([box, chamfer])!
  near(p.volume, 3840 - (20 * 2 * 5) / 2)
  near(p.area, 2 * (320 + 240 + 192) - 20 * (2 + 5 - Math.sqrt(29)) - 10)
  assert.equal(cad.boundary(p).shells[0].faces.length, 7)
})
test('twelve matched block fillets close the eight corners with spherical octants', () => {
  const r = 3
  const block = cad.build([box, feature({ dress: 1, reference: 1, edge: 300, radius: r })])!
  const [x, y, z] = [14, 10, 6]
  const volume =
    x * y * z + 2 * r * (x * y + x * z + y * z) + Math.PI * r * r * (x + y + z) + (4 * Math.PI * r ** 3) / 3
  const area = 2 * (x * y + x * z + y * z) + 2 * Math.PI * r * (x + y + z) + 4 * Math.PI * r * r
  near(block.volume, volume, 1)
  near(block.area, area, 0.5)
  assert.equal(block.topology.euler, 2)
  const v = block.mesh.vertProperties
  for (let i = 0; i < v.length; i += 3) {
    const d = Math.hypot(
      Math.max(0, Math.abs(v[i]) - 7),
      Math.max(0, Math.abs(v[i + 1]) - 5),
      Math.max(0, Math.abs(v[i + 2] - 6) - 3),
    )
    near(d, r, 0.008)
  }
  assert(cad.step(block).length > 0)
  assert(cad.stl(block).length > 0)
})
test('invalid or unsupported blend sizes cannot silently become constant blends', () => {
  for (const row of [
    { ...blend, end_radius: 30 },
    { ...blend, end_radius: -2 },
    { ...blend, second_bevel: 3 },
    { ...chamfer, end_radius: 3 },
    { ...chamfer, second_bevel: -1 },
    { ...chamfer, second_bevel: 20 },
    { ...blend, edge: 300, radius: 10, end_radius: 0 },
  ]) {
    assert.throws(() => cad.build([box, row]))
  }
  assert.throws(() => cad.build([feature({ shape: 1 }), { ...blend, edge: 301 }]))
})
test('round block STEP shares every quarter-circle with an octant and every generator with a plane', async () => {
  const q = await (
    await import('../src/queries.ts')
  ).startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
  const doc = [box, feature({ dress: 1, reference: 1, edge: 300, radius: 3 })]
  const p = cad.build(doc)!
  assert(p.analytic)
  near(p.analytic.volume, 14 * 10 * 6 + 6 * (140 + 84 + 60) + Math.PI * (270 + 36))
  near(p.analytic.area, 2 * (140 + 84 + 60) + Math.PI * (180 + 36))
  const step = new TextDecoder().decode(cad.step(p))
  for (const [kind, count] of [
    ['VERTEX_POINT', 24],
    ['EDGE_CURVE', 48],
    ['CIRCLE', 24],
    ['LINE', 24],
    ['ADVANCED_FACE', 26],
    ['CYLINDRICAL_SURFACE', 12],
    ['PLANE', 6],
    ['SPHERICAL_SURFACE', 8],
  ]) {
    assert.equal(step.split('=' + kind + '(').length - 1, count, kind + '')
  }
  const uses = new Set<string>()
  for (const [, id, sense] of step.matchAll(/=ORIENTED_EDGE\('',\*,\*,#(\d+),\.([FT])\.\)/g))
    uses.add(id + sense)
  assert.equal(uses.size, 96)
  const hits = q.solidPoints(doc, [
    { x: 10, y: 8, z: 12 },
    { x: 10, y: 8, z: 6 },
    { x: 0, y: 0, z: 6 },
    { x: 10, y: 3, z: 6 },
  ])
  for (const [i, d] of [Math.sqrt(27) - 3, Math.sqrt(18) - 3, -6, 0].entries()) {
    assert(hits[i].analytic)
    near(hits[i].signedDistance, d)
  }
  const transformed = [
    ...doc,
    feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 90 }),
    feature({ transform: 3, factor: 2 }),
  ]
  const a = cad.build(transformed, [
    { x: 0, y: 0, z: 0, angle: 0 },
    { x: 70, y: 0, z: 0, angle: 0 },
  ])!
  near(a.analytic!.volume, p.analytic.volume * 16)
  near(a.analytic!.centroid[1], -12)
  assert.equal(new TextDecoder().decode(cad.step(a)).split('=VERTEX_POINT(').length - 1, 48)
  assert.equal(cad.build([...doc, feature({ shape: 1, width: 3, cut: true, through: true })])!.analytic, null)
})
