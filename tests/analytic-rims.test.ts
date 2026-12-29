import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { feature } from '../src/project.ts'
import { startEngine, type Part } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const query = await startQueries(wasm)
const stock = feature({ shape: 1, width: 20, depth: 12 })
const bore = feature({ shape: 1, width: 6, cut: true, through: true })
const round = feature({ reference: 1, dress: 1, edge: 301, radius: 2 })
const bevel = feature({ reference: 1, dress: 2, edge: 302, bevel: 1 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-8, `${a} vs ${b}`)
const step = (part: Part) => new TextDecoder().decode(cad.step(part))
const pi = Math.PI

test('an upper quarter round integrates the outer toroidal band and preserves tangent circles', () => {
  const p = cad.build([stock, round])!
  // The upper 2 mm have outer radius 8 + sqrt(4-h²), with h measured from the tangent circle.
  const capVolume = pi * (128 + 16 * pi + 16 / 3)
  const capMoment = pi * (128 + 128 / 3 + 4)
  assert(p.analytic)
  near(p.analytic.volume, 1000 * pi + capVolume)
  near(p.analytic.centroid[2], (5000 * pi + 10 * capVolume + capMoment) / p.analytic.volume)
  near(p.analytic.area, pi * (100 + 64 + 200) + 4 * pi * (4 * pi + 2))
  assert.equal(step(p).match(/=TOROIDAL_SURFACE\(/g)?.length, 1)
  const hit = query.solidPoint([stock, round], { x: 10, y: 0, z: 12 })
  assert(hit.analytic)
  near(hit.signedDistance, Math.sqrt(8) - 2)
  near(hit.closest.x, 8 + Math.SQRT2)
  near(hit.closest.z, 10 + Math.SQRT2)
})

test('a chamfer and two through-bore rounds survive as exact conic and toroidal faces', () => {
  const lip = { ...round, reference: 2, radius: 1, extra_edges: [{ reference: 2, edge: 302 }] }
  const rows = [stock, bore, bevel, lip]
  const p = cad.build(rows)!
  const hole = pi * (90 + 2 * (16 - 2 * pi + 2 / 3))
  assert(p.analytic)
  near(p.analytic.volume, pi * (1100 + (100 + 90 + 81) / 3) - hole)
  near(p.analytic.area, pi * (220 + 19 * Math.SQRT2 + 100 - 16 + 81 - 16 + 60) + 4 * pi * (2 * pi - 1))
  const text = step(p)
  assert.equal(text.match(/=TOROIDAL_SURFACE\(/g)?.length, 2)
  assert.equal(text.match(/=CONICAL_SURFACE\(/g)?.length, 1)
  const lipHit = query.solidPoint(rows, { x: 3, y: 0, z: 0 })
  assert(lipHit.analytic)
  near(lipHit.signedDistance, Math.SQRT2 - 1)
  near(lipHit.closest.x, 4 - Math.SQRT1_2)
  near(lipHit.closest.z, 1 - Math.SQRT1_2)
  near(query.solidPoint(rows, { x: 9.5, y: 0, z: 0.5 }).signedDistance, 0)
  near(query.solidPoint(rows, { x: 9, y: 0, z: 1 }).signedDistance, -Math.SQRT1_2)
})

test('scaled and reflected rim bodies preserve analytics through assembly placement', () => {
  const fs = [
    stock,
    bore,
    round,
    bevel,
    { ...round, reference: 2, radius: 1, extra_edges: [{ reference: 2, edge: 302 }] },
  ]
  const first = cad.build(fs)!.analytic!
  const transformed = [...fs, feature({ transform: 2 }), feature({ transform: 3, factor: 2.5 })]
  const doc = cad.build(transformed, [
    { x: 1, y: 2, z: 10, angle: 30 },
    { x: 100, y: 2, z: 50, angle: 90 },
  ])!
  assert(doc.analytic)
  near(doc.analytic.volume, first.volume * 2 * 2.5 ** 3)
  near(doc.analytic.area, first.area * 2 * 2.5 ** 2)
  near(doc.analytic.centroid[0], 50.5)
  near(doc.analytic.centroid[1], 2)
  near(doc.analytic.centroid[2], 30 - first.centroid[2] * 2.5)
  const transformedHit = query.solidPoint(transformed, { x: 25, y: 0, z: -30 })
  assert(transformedHit.analytic)
  near(transformedHit.signedDistance, 2.5 * (Math.sqrt(8) - 2))
  const text = step(doc)
  assert.equal(text.match(/=CLOSED_SHELL\(/g)?.length, 2)
  assert.equal(text.match(/=TOROIDAL_SURFACE\(/g)?.length, 6)
  const edges = new Map<string, string[]>()
  for (const [, id] of text.matchAll(/(#\d+)=EDGE_CURVE\(/g)) edges.set(id, [])
  for (const [, id, orientation] of text.matchAll(/ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/g))
    edges.get(id)!.push(orientation)
  assert(edges.size > 0)
  for (const signs of edges.values()) assert.deepEqual(signs.sort(), ['F', 'T'])
})

test('an explicit top rim replaces the upper profile bevel and suppression restores it', () => {
  const preset = { ...stock, bevel: 1 }
  const both = cad.build([preset, { ...round, hidden: true }])!
  assert(both.analytic)
  near(both.analytic.volume, pi * (1000 + (2 * (100 + 90 + 81)) / 3))
  near(both.analytic.centroid[2], 6)
  const explicit = cad.build([preset, round])!
  const counterpart = cad.build([stock, round, bevel])!
  assert(explicit.analytic)
  near(explicit.analytic.volume, counterpart.analytic!.volume)
  near(explicit.analytic.area, counterpart.analytic!.area)
  const upperOnly = cad.build([
    { ...stock, sketch: true, support: 1 },
    feature({ profile: 1, depth: 12, bevel: 1 }),
  ])!
  assert(upperOnly.analytic)
  near(upperOnly.analytic.volume, pi * (1100 + 271 / 3))
  assert.equal(step(upperOnly).match(/=CONICAL_SURFACE\(/g)?.length, 1)
})

test('offset holes, blind holes and secondary chamfer treatments stay on the faceted path', () => {
  for (const fs of [
    [stock, { ...bore, x: 2 }, round],
    [stock, { ...bore, through: false, reference: 1, depth: 4 }, round],
    [stock, bevel, { ...round, reference: 2, edge: 401, radius: 0.2 }],
    [stock, { ...round, radius: 5 }],
  ]) {
    const part = cad.build(fs)!
    assert.equal(part.analytic, null)
    assert.equal(query.solidPoint(fs, { x: 10, y: 0, z: 12 }).analytic, false)
    assert.doesNotMatch(step(part), /=TOROIDAL_SURFACE\(/)
  }
})
