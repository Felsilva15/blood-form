import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { feature } from '../src/project.ts'
import { startEngine, type SectionCurves } from '../src/engine.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const middle = { axis: 2, percent: 50 }
function near(actual: number, expected: number, tol = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} differs from ${expected}`)
}
function centroid(s: SectionCurves, x: number, y: number, z: number) {
  near(s.world_centroid.x, x)
  near(s.world_centroid.y, y)
  near(s.world_centroid.z, z)
}
function moments(s: SectionCurves, uu: number, vv: number, uv: number) {
  const m = s.moments
  near(m.uu, uu)
  near(m.vv, vv)
  near(m.uv, uv)
  near(m.polar, uu + vv)
  near(m.principal_min + m.principal_max, m.polar)
  assert.ok(m.principal_max >= m.principal_min && m.principal_min > 0)
}

test('a shifted datum expresses the same centroid and principal axes in rotated coordinates', () => {
  const box = feature({ width: 12, length: 4, depth: 10, x: 321, y: -108, z: 28 })
  const top = cad.sectionCurves([box], middle)
  centroid(top, 321, -108, 33)
  moments(top, 64, 576, 0)
  const datum = feature({ datum: 5, x: 319, y: -111, z: 33, dir_x: 0, dir_y: 0, dir_z: 1, angle: 30 })
  const cut = cad.sectionCurves([box, datum], { reference: 2 })
  centroid(cut, 321, -108, 33)
  near(cut.centroid.x, Math.sqrt(3) + 1.5)
  near(cut.centroid.y, 1.5 * Math.sqrt(3) - 1)
  moments(cut, 192, 448, -128 * Math.sqrt(3))
  near(cut.moments.principal_min, 64)
  near(cut.moments.principal_max, 576)
  near(cut.moments.angle_deg, -30)
})

test('reversing a plane flips one local axis and the signed product, independent of sketch winding', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 6, y: 0 },
    { x: 0, y: 4 },
  ]
  for (const sign of [1, -1]) {
    const triangle = feature({
      shape: 4,
      width: 6,
      length: 4,
      x: 3,
      y: 2,
      depth: 5,
      path: sign > 0 ? path : [...path].reverse(),
    })
    const cut = cad.sectionCurves([triangle], {
      axis: 3,
      percent: sign > 0 ? 25 : 75,
      normal: { x: 0, y: 0, z: sign },
    })
    centroid(cut, 2, 4 / 3, 1.25)
    near(cut.centroid.x, sign * 2)
    near(cut.centroid.y, 4 / 3)
    moments(cut, 32 / 3, 24, -8 * sign)
  }
})

test('subtract an eccentric opening before shifting to the net centroid', () => {
  const box = feature({ width: 16, length: 12, depth: 8, x: 9100, y: -9500 })
  const pocket = feature({ width: 4, length: 2, x: 9102, y: -9499, cut: true, through: true })
  const result = cad.sectionCurves([box, pocket], middle)
  near(result.area, 184)
  centroid(result, 9100 - 2 / 23, -9500 - 1 / 23, 4)
  const k = (192 * 8) / 184
  moments(result, 2304 - 8 / 3 - k, 4096 - 32 / 3 - 4 * k, -2 * k)
})

test('disjoint islands inside an opening contribute both their own and their parallel-axis moments', () => {
  const outer = feature({ width: 40, length: 24, depth: 8 })
  const hole = feature({ width: 20, length: 10, cut: true, through: true })
  const tabs = feature({ width: 4, length: 6, depth: 8, nx: 2, dx: 12 })
  const cut = cad.sectionCurves([outer, hole, tabs], middle)
  assert.equal(cut.loops.length, 4)
  centroid(cut, 0, 0, 4)
  moments(cut, 46080 - (200 * 100) / 12 + 144, 128000 - (200 * 400) / 12 + 48 * (16 / 12 + 36), 0)
})

test('principal cuts and a reversed oblique cut of a translated cube recover its world center', () => {
  const cube = feature({ width: 20, length: 20, depth: 20, x: 5, y: -1, z: 4 })
  for (const axis of [0, 1, 2]) {
    const s = cad.sectionCurves([cube], { axis, percent: 50 })
    centroid(s, 5, -1, 14)
    moments(s, 160000 / 12, 160000 / 12, 0)
    near(s.moments.angle_deg, 0)
  }
  for (const sign of [1, -1]) {
    const s = cad.sectionCurves([cube], { axis: 3, percent: 50, normal: { x: sign, y: sign, z: 0 } })
    centroid(s, 5, -1, 14)
    near(s.centroid.x, -3 * Math.SQRT2 * sign)
    near(s.centroid.y, 14)
    const i = (160000 * Math.SQRT2) / 12
    moments(s, i, 2 * i, 0)
  }
})

test('annular section measures the actual 128-sided polygons, with no preferred principal axis', () => {
  const tube = feature({ shape: 8, width: 30, length: 10, depth: 5 })
  const s = cad.sectionCurves([tube], middle)
  const arc = Math.PI / 64
  const i = (128 * (15 ** 4 - 5 ** 4) * Math.sin(arc) * (2 + Math.cos(arc))) / 24
  centroid(s, 0, 0, 2.5)
  moments(s, i, i, 0)
  near(s.moments.angle_deg, 0)
})

test('a distant rotated strip retains its small principal moment even at 400000:1 aspect ratio', () => {
  const strip = feature({ width: 4000, length: 0.01, depth: 20, x: 9000, y: -9000, angle: 24 })
  const s = cad.sectionCurves([strip], middle)
  // The actual chord endpoints have been rounded to floating-point XYZ.
  // The very high aspect ratio amplifies a one-ulp taper in the centroid.
  near(s.world_centroid.x, 9000, 1e-7)
  near(s.world_centroid.y, -9000, 1e-7)
  near(s.world_centroid.z, 10)
  near(s.moments.angle_deg, 24)
  near(s.moments.principal_min, (4000 * 0.01 ** 3) / 12, 1e-10)
  near(s.moments.principal_max, (0.01 * 4000 ** 3) / 12, 0.05)
})
