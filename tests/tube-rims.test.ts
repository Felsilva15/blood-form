import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
import { feature, readProject, empty } from '../src/project.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const q = await startQueries(wasm)
const stock = feature({ shape: 8, width: 20, length: 6, depth: 12 })
const outside = feature({ dress: 1, reference: 1, edge: 301, radius: 2 })
const inside = feature({ dress: 2, reference: 1, edge: 304, bevel: 1 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, `${a} vs ${b}`)
const codes = (p: NonNullable<ReturnType<typeof cad.build>>) =>
  p.edges
    .filter((e) => e.owner === 0)
    .map((e) => e.code)
    .sort()

test('a direct tube exposes four independent complete circular picks', () => {
  const p = cad.build([{ ...stock, x: 2, y: -4, z: 6 }])!
  assert.deepEqual(codes(p), [301, 302, 303, 304])
  for (const { code, segments } of p.edges) {
    assert.equal(segments.length, 128 * 6)
    for (let i = 0; i < segments.length; i += 3) {
      near(Math.hypot(segments[i] - 2, segments[i + 1] + 4), code >= 303 ? 3 : 10)
      near(segments[i + 2], code % 2 === 1 ? 18 : 6)
    }
  }
})

test('inner and outer tube finishes match a coaxial through-cut, including STEP, STL and queries', () => {
  const fs = [stock, outside, inside]
  const p = cad.build(fs)!
  assert.deepEqual(codes(p), [302, 303])
  const alt = cad.build([
    { ...stock, shape: 1 },
    feature({ shape: 1, width: 6, cut: true, through: true }),
    outside,
    { ...inside, reference: 2, edge: 302 },
  ])!
  assert(p.analytic && alt.analytic)
  near(p.volume, alt.volume)
  near(p.area, alt.area)
  near(p.analytic.volume, alt.analytic.volume)
  near(p.analytic.area, alt.analytic.area)
  near(p.analytic.centroid[2], alt.analytic.centroid[2])
  assert.equal(p.topology.euler, 0)
  const step = new TextDecoder().decode(cad.step(p))
  assert.equal(step.match(/=TOROIDAL_SURFACE\(/g)?.length, 1)
  assert.equal(step.match(/=CONICAL_SURFACE\(/g)?.length, 1)
  assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 1)
  assert.equal(cad.stl(p).length, 84 + p.mesh.source.length * 50)
  near(q.solidPoint(fs, { x: 3, y: 0, z: 0 }).signedDistance, Math.SQRT1_2)
  near(q.solidPoint(fs, { x: 10, y: 0, z: 12 }).signedDistance, Math.sqrt(8) - 2)
})
test('multiple selections survive project reload and per-feature suppression', () => {
  const finish = {
    ...outside,
    radius: 1,
    extra_edges: [302, 303, 304].map((edge) => ({ reference: 1, edge })),
  }
  const { features } = readProject(JSON.stringify({ ...empty(), features: [stock, finish] }))
  const p = cad.build(features)!
  assert.deepEqual(codes(p), [])
  assert(p.analytic)
  // Equal inside and outside fillets cancel the signed radial moments of
  // the removed circular segments on each end.
  near(p.analytic.volume, Math.PI * (12 * (100 - 9) - 4 * (10 + 3) * (1 - Math.PI / 4)))
  near(p.analytic.centroid[2], 6)
  const text = new TextDecoder().decode(cad.step(p))
  assert.equal(text.match(/=TOROIDAL_SURFACE\(/g)?.length, 4)
  const restored = cad.build([stock, { ...finish, hidden: true }])!
  assert.deepEqual(codes(restored), [301, 302, 303, 304])
  near(restored.analytic!.volume, Math.PI * 12 * (100 - 9))
})

test('a second treatment on one inner chamfer preserves the other picks and uses faceted STEP', () => {
  const grouped = { ...inside, extra_edges: [{ reference: 1, edge: 303 }] }
  const second = feature({ dress: 1, reference: 2, edge: 502, radius: 0.2 })
  const p = cad.build([stock, grouped, second])!
  assert.equal(p.analytic, null)
  assert.deepEqual(codes(p), [301, 302])
  assert.deepEqual(
    p.edges
      .filter((e) => e.owner === 1)
      .map((e) => e.code)
      .sort(),
    [401, 402, 501],
  )
  assert.equal(p.topology.euler, 0)
  const step = new TextDecoder().decode(cad.step(p))
  assert.match(step, /CLOSED_SHELL/)
  assert.doesNotMatch(step, /TOROIDAL_SURFACE/)
  assert.equal(cad.stl(p).length, 84 + p.mesh.source.length * 50)
})

test('tube finishes maintain radial and axial clearances, refusing invalid selections', () => {
  const top = { ...inside, edge: 303, bevel: 3 }
  assert.throws(() => cad.build([stock, top, { ...outside, radius: 4 }]), /adjacent faces/)
  assert.throws(() => cad.build([{ ...stock, depth: 3 }, top]), /adjacent faces/)
  assert.throws(() => cad.build([stock, inside, inside]), /already uses/)
  assert.throws(() => cad.build([{ ...stock, shape: 1 }, inside]), /edge is unavailable/)
  assert.throws(() => cad.build([{ ...stock, nx: 2, dx: 30 }, inside]), /edge is unavailable/)
  assert.throws(() => cad.build([stock, { ...inside, edge: 305 }]), /edge is unavailable/)
  assert.throws(
    () => readProject(JSON.stringify({ ...empty(), features: [stock, { ...inside, edge: 305 }] })),
    /valid/,
  )
  const large = cad.build([stock, { ...outside, radius: 6 }])!
  assert.equal(large.analytic, null)
  assert.equal(large.topology.euler, 0)
  assert.equal(cad.stl(large).length, 84 + 50 * large.mesh.source.length)
})
