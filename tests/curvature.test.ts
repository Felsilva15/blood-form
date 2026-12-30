import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, empty } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0) => ({ x, y, z })
type Vector = ReturnType<typeof p>
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z
const near = (x: number, y: number, tolerance = 1e-9) => assert(Math.abs(x - y) < tolerance, x + ' vs ' + y)
const panel = [
  feature({ datum: 23, rail: [p(10, 0, 9), p(20, 0, 9), p(30, 0)] }),
  feature({ datum: 23, rail: [p(0, 8, -3.6), p(0, 16, -3.6), p(0, 24)] }),
  feature({ datum: 29, profiles: [1, 2] }),
]
const arc = feature({ datum: 40, rail: [p(20, 0), p(0, 20), p(-20, 0)] })
const extrude = feature({ datum: 27, profiles: [1], depth: 10 })

test('signed shape operator agrees with normal sections of an oblique saddle across its entire domain', () => {
  // The gallery surface is z=0.9x - 0.03x² - 0.45y + 0.01875y².
  // Its graph Hessian supplies normal curvature in any unit tangent direction.
  const rows = readProject(JSON.stringify({ ...empty(), features: panel })).features
  const before = JSON.stringify(rows)
  for (const u of [0, 0.1, 0.5, 0.75, 1])
    for (const v of [0, 0.25, 0.5, 0.6, 1]) {
      const r = cad.curvature(rows, 2, u, v)
      const x = 30 * u,
        y = 24 * v,
        zx = 0.9 - 0.06 * x,
        zy = -0.45 + 0.0375 * y,
        w = Math.hypot(zx, zy, 1)
      near(r.point.x, x)
      near(r.point.y, y)
      near(r.point.z, 0.9 * x - 0.03 * x * x - 0.45 * y + 0.01875 * y * y)
      near(dot(r.axis, p(-zx, -zy, 1)), w)
      near(r.gaussian, -0.00225 / w ** 4)
      near(r.mean, (-0.06 * (1 + zy ** 2) + 0.0375 * (1 + zx ** 2)) / (2 * w ** 3))
      assert(r.surface && r.k1 > 0 && r.k2 < 0)
      near(dot(r.direction1!, r.direction2!), 0)
      for (const [direction, k, radius] of [
        [r.direction1!, r.k1, r.radius1!],
        [r.direction2!, r.k2, r.radius2!],
      ] as const) {
        near(dot(direction, direction), 1)
        near(dot(direction, r.axis), 0)
        near(k, (-0.06 * direction.x ** 2 + 0.0375 * direction.y ** 2) / w)
        near(Math.abs(k) * radius, 1)
      }
    }
  assert.equal(JSON.stringify(rows), before)
})

test('reversing a cylinder reverses signed curvature and leaves radii unchanged across the rational seam', () => {
  const rows = [arc, extrude, feature({ datum: 38, profiles: [2] })]
  for (const t of [0, 0.1, 0.4999, 0.5, 0.5001, 0.7, 1]) {
    const front = cad.curvature(rows, 1, t, 0.35)
    const back = cad.curvature(rows, 2, 1 - t, 0.35)
    near(front.k2, -0.05)
    near(back.k1, 0.05)
    near(front.radius2!, 20)
    near(back.radius1!, 20)
    assert.equal(front.radius1, null)
    assert.equal(back.radius2, null)
    near(front.point.z, 3.5)
    near(Math.hypot(front.point.x, front.point.y), 20)
    near(Math.abs(front.direction1!.z), 1)
    near(front.gaussian, 0)
    near(front.mean, -back.mean)
  }
})

test('curve bending follows the sketch normal, while a spatial helix uses its analytic pitch', () => {
  for (const reverse of [false, true]) {
    const r = cad.curvature([{ ...arc, support: 1, reverse }], 0, 0.5)
    near(r.k1, reverse ? -0.05 : 0.05)
    near(r.point.z, 20)
    near(r.direction1!.z, -1)
    const spiral = feature({ datum: 22, turns: 1.5, pitch: 18, width: 14, reverse })
    const at = cad.curvature([spiral], 0, 0.25)
    assert(!at.surface && !at.signed)
    near(at.radius1!, 7 + (18 / (2 * Math.PI)) ** 2 / 7)
    near(at.point.z, 6.75)
    near(dot(at.direction1!, at.axis), 0)
    near(dot(at.direction1!, at.point), -7)
  }
  const inflection = feature({ datum: 41, rail: [p(0, 0), p(10, 10), p(20, -10), p(30, 0)] })
  assert(cad.curvature([inflection], 0, 0.25).k1 < 0)
  assert(cad.curvature([inflection], 0, 0.75).k1 > 0)
  const flat = cad.curvature([inflection], 0, 0.5)
  assert.equal(flat.radius1, null)
  assert.equal(flat.direction1, null)
})

test('sample location respects trim boundaries, parent suppression and edits', () => {
  const rows = [
    { ...panel[0] },
    { ...extrude, dir_y: 1, dir_z: 0 },
    feature({ datum: 1, support: 2, z: 15 }),
    feature({ datum: 34, profiles: [2], reference: 3 }),
  ]
  assert.throws(() => cad.curvature(rows, 3, 0.25, 0.5), /retained surface/)
  near(cad.curvature(rows, 3, 0.5, 0.5).point.x, 15)
  rows[2].z = 3
  near(cad.curvature(rows, 3, 0.25, 0.5).point.x, 7.5)
  rows[0].hidden = true
  assert.throws(() => cad.curvature(rows, 3, 0.5), /active/)
})

test('flat and singular samples are distinct, and an invalid request cannot return a stale result', () => {
  const guide = feature({ datum: 39, rail: [p(0, 0), p(10, 0), p(10, 10)] })
  assert.throws(() => cad.curvature([guide], 0, 0.5), /undefined/)
  const plane = cad.curvature([{ ...guide, rail: guide.rail.slice(0, 2) }, extrude], 1, 0.5)
  assert.equal(plane.direction1, null)
  assert.equal(plane.direction2, null)
  near(plane.gaussian, 0)
  for (const t of [-0.1, 1.1, NaN, Infinity]) {
    assert.throws(() => cad.curvature(panel, 2, t), /between/)
    assert.throws(() => cad.curvature(panel, 2, 0.5, t), /between/)
  }
  for (const i of [-1, 0.5, 3, 2 ** 32]) assert.throws(() => cad.curvature(panel, i, 0.2))
  assert.throws(() => cad.curvature([feature({})], 0, 0.5))
  near(cad.curvature(panel, 2, 0.5).k2, -0.06)
})
