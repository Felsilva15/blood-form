import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'
import type { Surface } from '../src/queries.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const uv = (u: number, v: number) => ({ u, v })
const unit = [uv(0, 0), uv(1, 0), uv(1, 1), uv(0, 1)]
const hole = [uv(0.25, 0.25), uv(0.75, 0.25), uv(0.75, 0.75), uv(0.25, 0.75)]
const line = { degree: 1, knots: [0, 0, 1, 1] }
const sheet: Surface = { u: line, v: line, points: [p(0, 0), p(12, 0), p(0, 8), p(12, 8)] }
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)
}

test('a signed translation carries both trim wires to the other end without changing the footprint area', () => {
  for (const d of [4, -4]) {
    const solid = engine.extrudeSurface(sheet, [unit, hole], p(3, -5, d), 8)
    near(solid.volume, 288)
    near(solid.centroid[0], 7.5)
    near(solid.centroid[1], 1.5)
    near(solid.centroid[2], d / 2)
    assert.equal(solid.topology.shells, 1)
    assert.equal(solid.topology.euler, 0)
    assert.equal(solid.topology.voids, 0)
    assert.ok(engine.stl(solid).length > 84)
  }
})

const cylinder: Surface = {
  u: { degree: 2, knots: [0, 0, 0, 1, 1, 1] },
  v: line,
  weights: [1, Math.SQRT1_2, 1, 1, Math.SQRT1_2, 1],
  points: [p(10, 0), p(10, 10), p(0, 10), p(10, 0, 8), p(10, 10, 8), p(0, 10, 8)],
}

test('the diagonal translation of a rational quarter cylinder integrates the projected area', () => {
  for (const amount of [3, -3]) {
    const result = engine.extrudeSurface(cylinder, [unit], p(amount, amount, 0), 8)
    near(result.volume, 480)
    assert.equal(result.topology.euler, 2)
    assert.equal(result.topology.shells, 1)
    assert.equal(engine.boundary(result).shells.length, 1)
  }
})

test('an oblique extrusion measures height against the inclined support, with a non-unit UV domain', () => {
  const sloped = {
    u: { degree: 1, knots: [-2, -2, 3, 3] },
    v: { degree: 1, knots: [2, 2, 8, 8] },
    points: [p(0, 0), p(12, 0), p(0, 8, 6), p(12, 8, 6)],
  }
  const triangle = [uv(-2, 2), uv(-2, 8), uv(3, 2)]
  const solid = engine.extrudeSurface(sloped, [triangle], p(0, -4, 3), 5)
  near(solid.volume, 288)
  near(solid.centroid[0], 4)
  near(solid.centroid[1], 2 / 3)
  near(solid.centroid[2], 3.5)
  assert.equal(solid.topology.euler, 2)
})

test('a bilinear saddle extrudes parallel to the vector without changing the cross-section along its path', () => {
  const saddle = { u: line, v: line, points: [p(0, 0, 4), p(12, 0, -4), p(0, 8, -4), p(12, 8, 4)] }
  const solid = engine.extrudeSurface(saddle, [unit, hole], p(0, 0, 5), 8)
  near(solid.volume, 360)
  // Integrate sqrt(1 + x² + 4y²/9) on [0,1]² minus [0,1/2]² for each cap.
  // Both caps contribute 192 times that integral. The wall area is 5 * (40 + 20).
  near(solid.analytic!.area, 481.54249486886)
  near(solid.analytic!.centroid[2], 2.5)
  assert.match(new TextDecoder().decode(engine.step(solid)), /CLOSED_SHELL/)
  assert.equal(solid.topology.euler, 0)
  assert.equal(solid.topology.shells, 1)
  assert.equal(solid.topology.voids, 0)
})

test('zero, tangential, folded and invalid sweeps fail before emitting a partial solid', () => {
  for (const vector of [p(0, 0), p(3, 4), p(NaN, 0, 2)])
    assert.throws(() => engine.extrudeSurface(sheet, [unit], vector))
  const folded = {
    u: cylinder.u,
    v: line,
    points: [p(10, 0), p(-10, 0, 5), p(10, 0, 10), p(10, 8), p(-10, 8, 5), p(10, 8, 10)],
  }
  assert.throws(() => engine.extrudeSurface(folded, [unit], p(0, 0, 2)))
  assert.throws(() => engine.extrudeSurface(cylinder, [unit], p(1, -1, 0)))
  assert.throws(() => engine.extrudeSurface(cylinder, [unit], p(1, 0, 0)))
  assert.throws(() => engine.extrudeSurface(sheet, [unit, hole, hole], p(0, 0, 1)))
  assert.throws(() => engine.extrudeSurface(sheet, [unit], p(0, 0, 1), 0))
  assert.throws(() => engine.extrudeSurface(sheet, [unit], p(0, 0, 1), 41))
  near(engine.extrudeSurface(sheet, [unit], p(0, 0, 1)).volume, 96)
})

test('a helical strip with matching projected ends is regular locally but cannot form a single graph', () => {
  const spiral: Surface = {
    u: { degree: 2, knots: [0, 0, 0, 0.25, 0.25, 0.5, 0.5, 0.75, 0.75, 1, 1, 1] },
    v: line,
    points: [
      p(10, 0, 0),
      p(10, 10, 1),
      p(0, 10, 2),
      p(-10, 10, 3),
      p(-10, 0, 4),
      p(-10, -10, 5),
      p(0, -10, 6),
      p(10, -10, 7),
      p(10, 0, 8),
      p(15, 0, 0),
      p(15, 15, 1),
      p(0, 15, 2),
      p(-15, 15, 3),
      p(-15, 0, 4),
      p(-15, -15, 5),
      p(0, -15, 6),
      p(15, -15, 7),
      p(15, 0, 8),
    ],
    weights: [
      1,
      Math.SQRT1_2,
      1,
      Math.SQRT1_2,
      1,
      Math.SQRT1_2,
      1,
      Math.SQRT1_2,
      1,
      1,
      Math.SQRT1_2,
      1,
      Math.SQRT1_2,
      1,
      Math.SQRT1_2,
      1,
      Math.SQRT1_2,
      1,
    ],
  }
  assert.throws(() => engine.extrudeSurface(spiral, [unit], p(0, 0, 0.5), 16))
})
