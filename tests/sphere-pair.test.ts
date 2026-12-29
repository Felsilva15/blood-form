import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { feature } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm),
  q = await startQueries(wasm)
const first = feature({ shape: 7, width: 20, z: -10 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
for (const op of ['union', 'intersection', 'cut']) {
  test(op + ' of overlapping spheres shares a single intersection circle between two spherical caps', () => {
    const second = {
      ...first,
      x: 10,
      intersect: op === 'intersection',
      cut: op === 'cut',
      z: op === 'cut' ? 10 : -10,
    }
    const doc = [first, second]
    const p = cad.build(doc)!
    assert(p.analytic)
    near(p.analytic.volume, Math.PI * (op === 'union' ? 2250 : op === 'cut' ? 2750 / 3 : 1250 / 3))
    near(p.analytic.area, Math.PI * (op === 'union' ? 600 : op === 'cut' ? 400 : 200))
    near(p.analytic.centroid[0], op === 'cut' ? -25 / 11 : 5)
    near(p.analytic.centroid[1], 0)
    const step = new TextDecoder().decode(cad.step(p))
    assert.equal(step.match(/=SPHERICAL_SURFACE\(/g)?.length, 2)
    assert.equal(step.match(/=CIRCLE\(/g)?.length, 1)
    assert.equal(step.match(/=EDGE_CURVE\(/g)?.length, 2)
    assert.equal(step.match(/=ORIENTED_EDGE\('',\*,\*,#\d+,\.F\.\)/g)?.length, 2)
    const hits = q.solidPoints(doc, [
      { x: 5, y: 0, z: 0 },
      { x: 5, y: Math.sqrt(75), z: 0 },
      { x: 5, y: 0, z: 12 },
    ])
    assert(hits.every((h) => h.analytic))
    near(hits[0].signedDistance, op === 'union' ? -Math.sqrt(75) : op === 'cut' ? 5 : -5)
    near(hits[1].signedDistance, 0)
    near(hits[2].signedDistance, op === 'intersection' ? 12 - Math.sqrt(75) : 3)
  })
}
test('an oblique spherical lens supports different cap radii and uniform scale', () => {
  const doc = [
    { ...first, width: 10, z: -5 },
    { ...first, width: 6, x: 2.4, y: 3.2, z: -3, intersect: true },
    feature({ transform: 3, factor: 2 }),
  ]
  const part = cad.build(doc)!
  assert(part.analytic)
  near(part.analytic.volume, 8 * Math.PI * (14 / 3 + 18))
  near(part.analytic.area, 4 * Math.PI * (10 + 18))
  near(part.analytic.centroid[0], (2 * 0.6 * 4 * 18) / (14 / 3 + 18))
  near(part.analytic.centroid[1], (2 * 0.8 * 4 * 18) / (14 / 3 + 18))
  assert.equal(cad.build([first, { ...first, x: 32 }])!.analytic, null)
})
test('independent, translated sphere histories export a common analytic intersection wire', () => {
  const a = [first, feature({ transform: 1, x: 2, y: 3, z: 4 })]
  const b = [first, feature({ transform: 1, x: 8, y: 3, z: 12 })]
  for (const op of ['union', 'cut', 'intersection'] as const) {
    const p = cad.combine(a, b, op)
    assert(p.analytic)
    near(p.analytic.volume, Math.PI * (op === 'union' ? 2250 : op === 'cut' ? 2750 / 3 : 1250 / 3))
    near(p.analytic.centroid[0], op === 'cut' ? 2 - 15 / 11 : 5)
    near(p.analytic.centroid[1], 3)
    near(p.analytic.centroid[2], op === 'cut' ? 4 - 20 / 11 : 8)
    const step = new TextDecoder().decode(cad.step(p))
    assert.equal(step.match(/=SPHERICAL_SURFACE\(/g)?.length, 2)
    assert.equal(step.match(/=CIRCLE\(/g)?.length, 1)
  }
  const hollow = cad.combine(a, [{ ...first, width: 6, z: 1, x: 2, y: 3 }], 'cut')
  near(hollow.analytic!.volume, (4 * Math.PI * (1000 - 27)) / 3)
  assert.equal(hollow.topology.voids, 1)
  assert.match(new TextDecoder().decode(cad.step(hollow)), /=BREP_WITH_VOIDS\(/)
})
