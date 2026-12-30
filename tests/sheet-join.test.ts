import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'
import { panels } from './sheet-stock.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const file = (features: Feature[]) => JSON.stringify({ ...empty(), features })
const join = (datum: number) => feature({ name: 'Join', datum, profiles: datum === 45 ? [2] : [2, 5] })
function close(a: number, b: number) {
  assert(Math.abs(a - b) < 1e-8, a + ' vs ' + b)
}
function point(rows: Feature[], u: number, v: number, x: number, y: number, z: number) {
  const p = cad.curvature(rows, rows.length - 1, u, v).point
  close(p.x, x)
  close(p.y, y)
  close(p.z, z)
}
test('Blend and Match retain boundary curvature under independent tension and moving datum edits', () => {
  for (const datum of [42, 43]) {
    const f = {
      ...join(datum),
      continuity: 2,
      target_continuity: datum === 42 ? 2 : 1,
      parameters: datum === 42 ? 'tension = 1 / 2\ntarget_tension = 2 / 3' : 'tension = 1 / 2',
    }
    const doc = readProject(file([...panels, f]))
    assert.throws(() => removeFeature(doc, 1))
    assert.throws(() => removeFeature(doc, 4))
    const rows = doc.features
    for (const height of [8, 4]) {
      rows[2].z = height
      assert.equal(cad.build(rows), null)
      for (const u of [0, 0.15, 0.4, 0.75, 1])
        for (const v of [0, 1]) {
          const s = 24 * u * (1 - u)
          point(rows, u, v, 30 * u, v ? 36 : datum === 42 ? 12 : 0, s + v * height)
          const r = cad.curvature(rows, 5, u, v)
          const a = cad.curvature(rows, v ? 4 : 1, u, v ? 0 : datum === 42 ? 1 : 0)
          close(r.axis.x, a.axis.x)
          close(r.axis.y, a.axis.y)
          close(r.axis.z, a.axis.z)
          close(r.mean, a.mean)
          close(r.gaussian, a.gaussian)
        }
    }
    rows[1].hidden = true
    assert.equal(cad.build(rows), null)
    assert.deepEqual(
      cad.patchWires(rows).map((r) => r.index),
      [4],
    )
    assert.throws(() => cad.sheetStep(rows, 5))
    rows[1].hidden = false
    assert.equal(cad.patchWires(rows).length, 3)
  }
})
test('Midsurface evaluates rational and polynomial skins at corresponding parameters', () => {
  const arc = feature({
    datum: 40,
    rail: [
      { x: 20, y: 0, z: 0 },
      { x: 0, y: 20, z: 0 },
      { x: -20, y: 0, z: 0 },
    ],
  })
  const wall = feature({ datum: 27, profiles: [1], depth: 10 })
  const flat = feature({
    datum: 39,
    rail: [
      { x: 24, y: 0, z: 0 },
      { x: -24, y: 0, z: 0 },
    ],
  })
  const rows = readProject(
    file([
      arc,
      wall,
      flat,
      { ...wall, profiles: [3] },
      { ...join(44), profiles: [2, 4], edge_fraction: 0.25 },
    ]),
  ).features
  for (const t of [0, 0.15, 0.5, 0.85, 1]) {
    const a = cad.curvature(rows, 1, t, 0.37).point
    point(rows, t, 0.37, a.x * 0.75 + 6 - 12 * t, a.y * 0.75, 3.7)
  }
  assert.match(new TextDecoder().decode(cad.sheetStep(rows, 4)), /RATIONAL_B_SPLINE_SURFACE/)
})
test('Extend uses a parameter ratio and stays usable for another operation', () => {
  const f = { ...join(45), sheet_edge: 3, parameters: 'tension = 1 / 2' }
  const rows = readProject(file([...panels, f])).features
  for (const t of [0, 0.25, 0.5, 2 / 3, 1]) {
    const u = t * 1.5
    point(rows, t, 0.4, 30 * u, 4.8, 24 * u * (1 - u))
  }
  const more = [...rows, { ...join(45), sheet_edge: 0, profiles: [6], tension: 1 }]
  point(more, 1, 0, 45, -12, -18)
  point(more, 1, 1, 45, 12, -18)
})
test('Sheet operations reject missing, duplicated, trimmed and singular inputs and invalid settings', () => {
  for (const f of [
    { ...join(44), edge_fraction: 0 },
    { ...join(44), edge_fraction: 1 },
    { ...join(42), tension: 0 },
    { ...join(42), target_tension: -1 },
    { ...join(43), sheet_edge: 4 },
    { ...join(42), continuity: 3 },
    { ...join(42), profiles: [2, 2] },
    { ...join(43), profiles: [1, 5] },
    { ...join(45), profiles: [] },
    { ...join(44), reverse: true },
  ]) {
    assert.throws(() => cad.build([...panels, f]), JSON.stringify(f))
  }
  const fence = feature({ datum: 1, support: 2, z: 10 })
  const trim = feature({ datum: 34, profiles: [2], reference: 6 })
  assert.throws(() => cad.build([...panels, fence, trim, { ...join(45), profiles: [7] }]))
})

test('Continuity measures each edge pair and distinguishes G0, G1 and G2 on the same span', () => {
  for (const order of [0, 1, 2]) {
    const rows = [...panels, { ...join(42), continuity: order, target_continuity: order }]
    for (const [side, j, target] of [
      [0, 1, 1],
      [1, 4, 0],
    ]) {
      const r = cad.continuity(rows, 5, side, j, target)
      assert.equal(r.samples, 17)
      close(r.gap, 0)
      if (order === 0) assert(r.angle > 18)
      else close(r.angle, 0)
      if (order === 1) assert(r.bend > 0.15)
      if (order === 2) close(r.bend, 0)
      close(cad.continuity(rows, 5, side, j, target, true).gap, 30)
    }
  }
  const before = file(panels)
  const e = cad.continuity(panels, 1, 1, 4, 0)
  close(e.gap, Math.hypot(24, 8))
  close(e.angle, 0)
  close(e.bend, 0)
  for (const bad of [-1, 0.25, 5, 2 ** 32 + 1, 0, 1])
    assert.throws(() => cad.continuity(panels, 1, 1, bad, 0))
  assert.throws(() => cad.continuity(panels, 1, 1, 4, 4))
  assert.equal(file(panels), before)
})

test('Surface links survive a history move, reopen and removal of an unrelated datum', () => {
  for (const datum of [42, 43, 44, 45]) {
    const original = readProject(file([...panels, join(datum), feature({ datum: 38, profiles: [6] })]))
    const moved = readProject(file([...original.features, feature({ datum: 3, x: -5 })]))
    for (let i = 7; i > 0; i--) swapFeatures(moved.features, i, i - 1)
    const doc = readProject(file(moved.features))
    assert.deepEqual(doc.features[6].profiles, datum === 45 ? [3] : [3, 6])
    assert.deepEqual(doc.features[7].profiles, [7])
    assert.equal(cad.build(doc.features), null)
    removeFeature(doc, 0)
    assert.deepEqual(doc.features, original.features)
  }
})
