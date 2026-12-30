import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const at = { x: 0, y: 0, z: 0, angle: 0 }
const placed = { ...at, component: 1 }
const part = (...features: Feature[]) => ({ ...empty(), name: 'Inspection part', features })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
const block = feature({ width: 10, length: 6, depth: 2 })
const pin = feature({ shape: 1, width: 6, depth: 6 })

test('independent sources at one origin distinguish a shaft inside a bore, contact and penetration', () => {
  const body = [feature({ shape: 8, width: 20, length: 10, depth: 10 })]
  const placements = [at, { ...placed, z: 2 }]
  const fit = [part(pin)]
  assert.deepEqual(cad.interference(body, placements, fit), [])
  const gap = cad.clearance(body, placements, 0, 1, fit)
  assert(gap.analytic)
  near(gap.distance, 2)
  near(gap.first.x, 5)
  near(gap.second.x, 3)
  const tangent = [part({ ...pin, width: 10 })]
  near(cad.clearance(body, placements, 0, 1, tangent).distance, 0)
  assert.deepEqual(cad.interference(body, placements, tangent), [])
  const larger = [part({ ...pin, width: 12 })]
  near(cad.interference(body, placements, larger)[0].volume, 66 * Math.PI)
})

test('interference and clearance resolve a suppressed parent, independent source IDs and a reversed axis', () => {
  const sources = [
    part(feature({ shape: 1, width: 8, depth: 10 })),
    part(feature({ shape: 1, width: 4, depth: 4 })),
  ]
  const items = [
    { ...at, x: 12, y: 2, z: 1, angle: 90, suppressed: true },
    { ...placed, parent: 1 },
    { ...placed, parent: 1, x: 9, z: 2, component: 2 },
    { ...placed, parent: 1, z: 6, angle_y: 180, component: 2 },
  ]
  const report = cad.interference([], items, sources)
  assert.equal(report.length, 1)
  assert.deepEqual([report[0].first, report[0].second], [1, 3])
  near(report[0].volume, 16 * Math.PI)
  const gap = cad.clearance([], items, 1, 2, sources)
  assert(gap.analytic)
  near(gap.distance, 3)
  near(gap.first.y, 6)
  near(gap.second.y, 9)
  near(cad.clearance([], items, 1, 3, sources).distance, 0)
  assert.throws(() => cad.clearance([], items, 0, 1, sources))
})

test('different facet counts and disconnected shells detect complete containment in either order', () => {
  const shell = [feature({ width: 12, length: 12, depth: 12 })]
  const lug = feature({ width: 2, length: 2, depth: 2, z: 5 })
  const parts = [part({ ...lug, x: 25 }, lug)]
  for (const poses of [
    [at, placed],
    [placed, at],
  ]) {
    near(cad.interference(shell, poses, parts)[0].volume, 8)
    const result = cad.clearance(shell, poses, 0, 1, parts)
    assert.equal(result.analytic, false)
    assert.equal(result.distance, 0)
    assert.deepEqual(result.first, result.second)
    assert(Math.abs(result.first.x) <= 1 && result.first.z >= 5 && result.first.z <= 7)
  }
})

test('pitched blocks use both local extents for face clearance, touch and partial volume', () => {
  const parts = [part(feature({ width: 2, length: 4, depth: 6 }))]
  const pose = { ...placed, angle_y: 90, z: 1, x: 8 }
  const gap = cad.clearance([block], [at, pose], 0, 1, parts)
  near(gap.distance, 3)
  near(gap.first.x, 5)
  near(gap.second.x, 8)
  assert.deepEqual(cad.interference([block], [at, { ...pose, x: 5 }], parts), [])
  near(cad.interference([block], [at, { ...pose, x: 4 }], parts)[0].volume, 8)
})

test('heterogeneous ball witnesses use the opposite support and preserve query order', () => {
  const stock = [feature({ shape: 1, width: 10, depth: 12 })]
  const ball = [part(feature({ shape: 7, width: 4 }))]
  const poses = [at, { ...placed, x: 6, y: 8, z: 4 }]
  const a = cad.clearance(stock, poses, 0, 1, ball)
  const b = cad.clearance(stock, poses, 1, 0, ball)
  assert(a.analytic && b.analytic)
  near(a.distance, 3)
  near(a.first.x, 3)
  near(a.first.y, 4)
  near(a.second.x, 4.8)
  near(a.second.y, 6.4)
  assert.deepEqual(a.first, b.second)
  assert.deepEqual(a.second, b.first)
  const box = cad.clearance([feature({ width: 6, length: 8, depth: 12 })], poses, 0, 1, ball)
  assert(!box.analytic)
  near(box.distance, 3)
  const hollow = [feature({ shape: 7, width: 10 }), feature({ shell_kind: 4, thickness: 1 })]
  const nested = [at, { ...placed, z: 3 }]
  near(cad.clearance(hollow, nested, 0, 1, ball).distance, 2)
  assert.deepEqual(cad.interference(hollow, nested, ball), [])
})

test('offset cores use both radii on unequal tori and rounded blocks', () => {
  const torus = (r: number, w: number) => [
    feature({ sketch: true, shape: 1, width: w, x: r, support: 1 }),
    feature({ form: 1, profile: 1, axis_x: 0 }),
  ]
  const ring = cad.clearance(torus(8, 4), [at, { ...placed, z: 4 }], 0, 1, [part(...torus(5, 2))])
  assert(ring.analytic)
  near(ring.distance, 2)
  near(ring.first.z, 1.6)
  near(ring.second.z, 3.2)
  const rounded = (width: number, length: number, depth: number, radius: number) => [
    feature({ width, length, depth }),
    feature({ dress: 1, reference: 1, edge: 300, radius }),
  ]
  const gap = cad.clearance(rounded(10, 8, 6, 1), [at, { ...placed, x: 9, y: 8, z: -1 }], 0, 1, [
    part(...rounded(8, 6, 8, 2)),
  ])
  assert(gap.analytic)
  near(gap.distance, 2)
  near(gap.first.x, 4.6)
  near(gap.first.y, 3.8)
  near(gap.second.x, 5.8)
  near(gap.second.y, 5.4)
})

test('reject broken sources and never substitute the default part', () => {
  for (const library of [[], [part()], [part(feature({ sketch: true }))], [part({ ...pin, width: 0 })]]) {
    assert.throws(() => cad.interference([block], [at, placed], library))
    assert.throws(() => cad.clearance([block], [at, placed], 0, 1, library))
  }
  const stale = [at, at, { ...placed, suppressed: true }]
  assert.throws(() => cad.interference([block], stale, []))
  assert.throws(() => cad.clearance([block], stale, 0, 1, []))
  near(cad.interference([block], stale, [part(pin)])[0].volume, 120)
})
