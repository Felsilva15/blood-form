import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startQueries, type Surface } from '../src/queries.ts'
import { startEngine } from '../src/engine.ts'
const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const e = await startEngine(wasm),
  q = await startQueries(wasm)
const line = { degree: 1, knots: [0, 0, 1, 1] }
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const p = (x: number, y: number, z: number) => ({ x, y, z })
const uv = (u: number, v: number) => ({ u, v })
const rect = (a: number, b: number, c: number, d: number) => [uv(a, b), uv(c, b), uv(c, d), uv(a, d)]
const rim = rect(0, 0, 1, 1)
const hole = rect(0.25, 0.25, 0.75, 0.75)
const profile: Surface = {
  u: quad,
  v: line,
  points: [p(0, 0, 0), p(5, 0, 8), p(10, 0, 0), p(0, 6, 0), p(5, 6, 8), p(10, 6, 0)],
}
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-8, x + ' vs ' + y)
test('projected integral includes holes on a rectangular chart with a parabolic roof', () => {
  const s = q.insertKnot(profile, 'u', 0.4)
  const length = (h: number) => h * Math.sqrt(100 + 256 * h * h) + (100 / 16) * Math.asinh(1.6 * h)
  for (const n of [4, 11])
    for (const z of [-3, 3]) {
      const b = e.extrudeSurface(s, [rim, hole], p(0, 0, z), n)
      const m = b.analytic!
      near(m.volume, 135)
      near(m.centroid[0], 5)
      near(m.centroid[1], 3)
      // Mean height of full patch 8/3. Removed central region has mean 11/3.
      near(m.centroid[2], ((4 * 8) / 3 - 11 / 3) / 3 + z / 2)
      near(m.area, (2 * (6 * length(1) - 3 * length(0.5))) / 2 + 3 * (32 + 16))
      assert.equal(b.topology.euler, 0)
    }
})
test('quarter circle translated along its diagonal has analytic area and volume', () => {
  const s = {
    ...profile,
    points: [p(10, 0, 0), p(10, 10, 0), p(0, 10, 0), p(10, 0, 6), p(10, 10, 6), p(0, 10, 6)],
    weights: [1, Math.SQRT1_2, 1, 1, Math.SQRT1_2, 1],
  }
  const v = p(2, 2, 0)
  const m = e.extrudeSurface(s, [rim], v).analytic!
  near(m.volume, 240)
  near(m.centroid[2], 3)
  near(m.centroid[0], (10 * (0.5 + Math.PI / 4)) / 2 + 1)
  near(m.centroid[1], m.centroid[0])
  near(m.area, 60 * Math.PI + 80 + 24 * Math.SQRT2)
  assert.throws(() => e.extrudeSurface(s, [rim], p(1, -1, 0)), /projection|prism|extrusion|surface/i)
})
test('refuse a narrow sign reversal in the extrusion projection, between samples', () => {
  const u = { degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1] }
  const xs = [-29.7848, 66.30853333333332, -147.5981333333333, 328.4952]
  const s = { u, v: line, points: [0, 10].flatMap((y) => xs.map((x, i) => p(x, y, i * 10))) }
  assert.throws(() => e.extrudeSurface(s, [rim], p(0, 0, 1), 4), /projection|prism|extrusion|surface/i)
})
