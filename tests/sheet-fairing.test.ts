import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, readProject, feature, type Feature } from '../src/project.ts'
import { panels } from './sheet-stock.ts'
const e = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const arc = feature({ name: 'Rim', datum: 40, rail: [p(20, 0), p(0, 20), p(-20, 0)] })
const wall = feature({ name: 'Shell', datum: 27, profiles: [1], depth: 20 })
const morph = feature({
  datum: 51,
  profiles: [2],
  offset_x: 0.37,
  offset_y: 0.6,
  z: 1,
  x: 0.3,
  y: -0.2,
  continuity: 2,
})
const fair = feature({ datum: 50, profiles: [2], continuity: 0 })
const project = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
function near(x: number, y: number) {
  assert(Math.abs(x - y) < 1e-7, x + ' vs ' + y)
}

test('Rational morph locks tangent and curvature, and follows handle parameters across reload', () => {
  for (const u of [0.37, 0.6]) {
    const rows = project([
      arc,
      wall,
      { ...morph, parameters: 'offset_x = ' + u + '\nz = 1/2\ntension = 2' },
    ]).features
    assert.equal(e.build(rows), null)
    for (const [a, b] of [
      [u, 0.6],
      [0, 0.52],
      [0.39, 0],
      [1, 0.48],
      [0.7, 1],
    ]) {
      const prev = e.curvature(rows, 1, a, b)
      const hit = e.curvature(rows, 2, a, b)
      const edge = a === 0 || a === 1 || b === 0 || b === 1
      near(hit.point.x - prev.point.x, edge ? 0 : 0.3)
      near(hit.point.y - prev.point.y, edge ? 0 : -0.2)
      near(hit.point.z - prev.point.z, edge ? 0 : 0.5)
      if (edge) {
        near(hit.mean, prev.mean)
        near(hit.gaussian, prev.gaussian)
        for (const key of ['x', 'y', 'z'] as const) near(hit.axis[key], prev.axis[key])
      }
    }
    assert.match(new TextDecoder().decode(e.sheetStep(rows, 2)), /RATIONAL_B_SPLINE_SURFACE/)
  }
})

test('Fairing matches the independent nine-pole system with each boundary locked', () => {
  // For the arch refined at 1/2 the z poles are [0,4,8,4,0] in
  // every row. Eliminate the 16 fixed terms, solve the 3x3 free
  // grid in rational arithmetic and apply [1,2,1]/4 on each axis.
  for (const [strength, expected] of [
    [1, 1336 / 253],
    [2, 9904 / 2003],
    [3, 90426 / 19051],
    [5, 170476 / 37691],
  ]) {
    const rows = project([...panels.slice(0, 2), { ...fair, tension: strength }]).features
    const q = e.curvature(rows, 2, 0.5, 0.5)
    near(q.point.z, expected)
    for (const t of [0.18, 0.37, 0.7]) {
      for (const v of [0, 1]) {
        const w = e.curvature(rows, 2, t, v)
        near(w.point.z, 24 * t * (1 - t))
        near(w.point.y, v * 12)
        near(w.point.x, t * 30)
      }
    }
  }
})

test('Fairing and morph reject trimmed, collapsed, folded or inactive inputs without stale results', () => {
  const base = panels.slice(0, 2)
  for (const row of [
    { ...morph, offset_x: 0 },
    { ...morph, offset_y: 1 },
    { ...morph, x: 0, y: 0, z: 0 },
    { ...morph, x: 85, z: 0 },
    { ...fair, tension: 0 },
    { ...fair, reverse: true },
    { ...fair, continuity: 3 },
  ]) {
    assert.throws(() => e.build([...base, row]))
  }
  const fence = feature({ datum: 1, support: 2, z: 8 })
  assert.throws(() =>
    e.build([
      ...base,
      fence,
      feature({ datum: 34, reference: 3, profiles: [2] }),
      { ...morph, profiles: [4] },
    ]),
  )
  const input = [{ ...arc, hidden: true }, wall, morph]
  assert.equal(e.build(input), null)
  assert.deepEqual(e.patchWires(input), [])
  assert.throws(() => e.sheetStep(input, 2))
})

test('Fair rejects an affine net both at the origin and far from it', () => {
  for (const x of [0, 5000]) {
    const y = x * 0.75
    const floor = feature({ datum: 39, rail: [p(x, y), p(x + 36.1, y)] })
    const panel = feature({ datum: 27, profiles: [1], dir_y: 1, dir_z: 0, depth: 12.2 })
    assert.equal(e.build([floor, panel]), null)
    assert.throws(() => e.build([floor, panel, { ...fair, continuity: 2, tension: 1 }]))
  }
})
