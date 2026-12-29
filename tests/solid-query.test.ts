import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startQueries, type XYZ } from '../src/queries.ts'
import { feature } from '../src/project.ts'

const q = await startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z: number): XYZ => ({ x, y, z })
const box = feature({ width: 12, length: 6, depth: 4 })
const cylinder = feature({ shape: 1, width: 10, depth: 10 })

function near(n: number, target: number, tol = 1e-9) {
  assert.ok(Math.abs(n - target) < tol, `${n} expected ${target}`)
}

function check(actual: ReturnType<typeof q.solidPoint>, distance: number, analytic: boolean, closest?: XYZ) {
  assert.equal(actual.analytic, analytic)
  assert.equal(actual.classification, distance < 0 ? 'inside' : distance === 0 ? 'boundary' : 'outside')
  near(actual.signedDistance, distance)
  if (closest) {
    near(actual.closest.x, closest.x)
    near(actual.closest.y, closest.y)
    near(actual.closest.z, closest.z)
  }
}

test('Closed faceted solids return face, edge, corner and boundary distances in one replay', () => {
  const points = [p(1, 1, 1), p(8, 2, 3), p(8, 6, 3), p(8, 6, 5), p(6, 3, 4), p(6 + 1e-9, 2, 2)]
  const results = q.solidPoints([box], points)
  assert.equal(results.length, points.length)
  check(results[0], -1, false, p(1, 1, 0))
  check(results[1], 2, false, p(6, 2, 3))
  check(results[2], Math.sqrt(13), false, p(6, 3, 3))
  check(results[3], Math.sqrt(14), false, p(6, 3, 4))
  check(results[4], 0, false, p(6, 3, 4))
  check(results[5], 0, false, p(6, 2, 2))
})

test('Inside tests account for enclosed voids, open bores and disjoint material', () => {
  const tool = feature({ width: 3, length: 2, depth: 2, z: 3, cut: true })
  check(q.solidPoint([box, tool], p(0, 0, 1.75)), 0.75, false, p(0, 0, 1))
  check(q.solidPoint([box, tool], p(0, 0, 0.75)), -0.25, false, p(0, 0, 1))
  check(q.solidPoint([box, { ...tool, through: true }], p(0, 0.5, 2)), 0.5, false, p(0, 1, 2))
  const pair = [box, { ...box, x: 20 }]
  check(q.solidPoint(pair, p(20, 0, 1)), -1, false, p(20, 0, 0))
  check(q.solidPoint(pair, p(12, 0, 1)), 2, false, p(14, 0, 1))
})

test('Axisymmetric queries retain exact curved boundaries, transformed axes and a cone apex', () => {
  check(q.solidPoint([cylinder], p(3, 4, 5)), 0, true, p(3, 4, 5))
  check(q.solidPoint([cylinder], p(6, 8, 5)), 5, true, p(3, 4, 5))
  check(q.solidPoint([cylinder], p(0, 0, 2)), -2, true, p(0, 0, 0))
  check(q.solidPoint([{ ...cylinder, shape: 8, length: 4 }], p(0, 0, 4)), 2, true, p(2, 0, 4))
  const front = [{ ...cylinder, sketch: true, support: 1 }, feature({ profile: 1, depth: 10 })]
  check(q.solidPoint(front, p(6, -2, 8)), 5, true, p(3, -2, 4))
  const cone = { ...cylinder, shape: 6, length: 0, depth: 5 }
  check(q.solidPoint([cone], p(4, 0, 3)), Math.SQRT2, true, p(3, 0, 2))
  check(q.solidPoint([cone], p(0, 0, 6)), 1, true, p(0, 0, 5))
})

test('Counterbore and shoulder transitions exclude artificial internal caps', () => {
  const boss = { ...cylinder, width: 6, depth: 5, reference: 1 }
  const bore = { ...cylinder, width: 2, reference: 2, cut: true, through: true }
  const counter = { ...bore, width: 4, depth: 2, through: false }
  const stack = [cylinder, boss, bore, counter]
  const r = q.solidPoints(stack, [
    p(2.5, 0, 10),
    p(4, 0, 10.25),
    p(1.5, 0, 13.1),
    p(2.5, 0, 13),
    p(0.5, 0, 6),
  ])
  check(r[0], -0.5, true, p(3, 0, 10))
  check(r[1], 0.25, true, p(4, 0, 10))
  check(r[2], 0.1, true, p(1.5, 0, 13))
  check(r[3], -0.5, true)
  check(r[4], 0.5, true, p(1, 0, 6))
})

test('Spheres and full circular revolutions handle ambiguous centers deterministically', () => {
  const ball = { ...cylinder, shape: 7, x: 1, y: 2, z: 3 }
  check(q.solidPoint([ball], p(1, 2, 8)), -5, true, p(6, 2, 8))
  check(q.solidPoint([ball], p(1, 5, 12)), 0, true, p(1, 5, 12))
  const torus = [feature({ sketch: true, shape: 1, x: 5, width: 4 }), feature({ form: 1, profile: 1 })]
  const r = q.solidPoints(torus, [p(0, 0, 0), p(5, 0, 0), p(3, 2, 4)])
  check(r[0], 3, true, p(3, 0, 0))
  check(r[1], -2, true, p(7, 0, 0))
  check(r[2], 0, true, p(3, 2, 4))
})

test('Empty, invalid, non-manifold and oversized inputs fail without poisoning later queries', () => {
  const origin = p(0, 0, 0)
  for (const fs of [[], [{ ...box, hidden: true }], [{ ...box, depth: 0 }], [box, { ...box, x: 12, y: 6 }]]) {
    assert.throws(() => q.solidPoint(fs, origin))
  }
  for (const points of [[], [origin, p(NaN, 0, 0)], [p(1e9, 0, 0)], Array(4097).fill(origin)]) {
    assert.throws(() => q.solidPoints([box], points))
  }
  check(q.solidPoint([box], origin), 0, false, origin)
})

test('Near a diagonal of a large face the sign is stable on both sides of the tolerance band', () => {
  const side = 10000
  const large = feature({ width: side, length: side, depth: side })
  const offsets = [-1e-6, -1e-7, -2e-8, -9e-9, 0, 9e-9, 2e-8, 1e-7, 1e-6]
  const points = offsets.map((d) => p(2500, 2500, side + d))
  const rows = q.solidPoints([large], points)
  for (const [i, d] of offsets.entries())
    check(rows[i], Math.abs(d) <= 1e-8 ? 0 : d, false, p(2500, 2500, side))
})
