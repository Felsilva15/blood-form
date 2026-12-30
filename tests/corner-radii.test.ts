import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine, type Part } from '../src/engine.ts'
import { feature, empty, readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const point = (x: number, y: number) => ({ x, y })
const path = [point(0, 0), point(20, 0), point(20, 8), point(8, 8), point(8, 18), point(0, 18)]
const profile = feature({ name: 'Elbow', sketch: true, shape: 4, path, width: 20, length: 18, x: 10, y: 9 })
const radii = [1, 2, 0, 3, 1, 0]
const extrusion = feature({ name: 'Base', profile: 1, depth: 6, corner_radii: radii })
const decoded = (part: Part) => new TextDecoder().decode(cad.step(part))
const near = (a: number, b: number, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
const loss = 1 - Math.PI / 4
function verify(part: Part, curves: number, euler = 2, shells = 1) {
  assert.equal(part.topology.euler, euler)
  assert.equal(part.topology.shells, shells)
  assert.ok(cad.stl(part).length > 84)
  const text = decoded(part)
  assert.doesNotMatch(text, /NaN|Infinity/)
  assert.equal(text.split('=CYLINDRICAL_SURFACE(').length - 1, curves)
  assert.equal(text.split('=MANIFOLD_SOLID_BREP(').length - 1, shells)
  const edges = new Map<string, string[]>()
  for (const [, id, sense] of text.matchAll(/=ORIENTED_EDGE\('',\*,\*,#(\d+),\.([TF])\.\)/g))
    edges.set(id, [...(edges.get(id) ?? []), sense])
  assert.equal(edges.size, text.split('=EDGE_CURVE(').length - 1)
  assert.ok(edges.size > 0)
  for (const senses of edges.values()) assert.deepEqual(senses.sort(), ['F', 'T'])
}

test('corner radii follow original vertex numbers through winding, edits and signed placement', () => {
  const part = cad.build([profile, extrusion])!
  const area = 240 + 3 * loss
  near(part.analytic!.volume, 6 * area)
  near(part.analytic!.area, 2 * area + 6 * (76 + 7 * (Math.PI / 2 - 2)))
  near(part.analytic!.centroid[2], 3)
  verify(part, 4)
  const reversed = cad.build([
    { ...profile, path: path.toReversed() },
    { ...extrusion, corner_radii: radii.toReversed() },
  ])!
  for (let i = 0; i < 3; i++) near(reversed.analytic!.centroid[i], part.analytic!.centroid[i])
  const revised = cad.build([
    { ...profile, parameters: 'width = 40' },
    { ...extrusion, corner_radii: [1, 2, 0, 4, 1, 0], reverse: true, z: -2, depth: 10 },
  ])!
  near(revised.analytic!.volume, 10 * (480 + 10 * loss))
  near(revised.analytic!.centroid[2], -7)
  verify(revised, 4)
  const tilted = cad.build([
    { ...profile, support: 1, angle: 30 },
    { ...extrusion, symmetric: true },
  ])!
  near(tilted.analytic!.volume, part.analytic!.volume)
  near(tilted.analytic!.centroid[1], 0)
  verify(tilted, 4)
  const original = cad.build([{ ...profile, sketch: false, depth: 6, corner_radii: radii }])!
  near(original.analytic!.volume, part.analytic!.volume)
  verify(original, 4)
})

test('filleted prisms preserve cap and planar support keys, suppress chord supports and participate in cuts', () => {
  const initial = cad.build([profile, extrusion])!
  const keys = (part: Part) =>
    [...part.frames.values()]
      .flatMap(({ face }) => (face?.owner === 1 ? [face.code] : []))
      .sort((a, b) => a - b)
  assert.deepEqual(keys(initial), [1, 2, 11, 12, 13, 14, 15, 16])
  const hole = feature({ width: 2, length: 3, x: 4, y: 4, cut: true, through: true })
  const cut = cad.build([profile, extrusion, hole])!
  near(cut.volume, initial.volume - 36, 1e-6)
  assert.equal(cut.analytic, null)
  verify(cut, 0, 0)
  const again = cad.build([profile, extrusion, { ...hole, hidden: true }])!
  near(again.analytic!.volume, initial.analytic!.volume)
  verify(again, 4)
  const resized = cad.build([profile, { ...extrusion, corner_radii: [0, 0, 0, 3, 0, 0] }, hole])!
  assert.ok(resized.volume > cut.volume)
  const support = feature({ face: 11, reference: 2, sketch: true, width: 1, length: 1 })
  const onWall = cad.build([profile, extrusion, support])!
  near(onWall.frames.get(2)!.origin[1], 0)
  verify(onWall, 4)
})

test('later transforms and repeats use the resulting solid and never stale cylindrical walls', () => {
  const rows = [profile, extrusion]
  const base = cad.build(rows)!
  const shifted = cad.build([...rows, feature({ transform: 1, x: 25 })])!
  near(shifted.centroid[0], base.centroid[0] + 25)
  near(shifted.analytic!.centroid[0], base.analytic!.centroid[0] + 25)
  verify(shifted, 4)
  const tilted = cad.build([
    ...rows,
    feature({ transform: 4, support_b: 2, x: 3, y: 4, z: 5 }),
    feature({ transform: 2, dir_x: 1, dir_z: 0, pivot_x: 1 }),
    feature({ transform: 3, factor: 1.5 }),
  ])!
  const [x, y, z] = base.analytic!.centroid
  const placed = [2 - 5 - z, 3 + x, 4 + y]
  placed.forEach((v, i) => near(tilted.analytic!.centroid[i], v * 1.5))
  near(tilted.analytic!.volume, base.analytic!.volume * 1.5 ** 3)
  near(tilted.analytic!.area, base.analytic!.area * 1.5 ** 2)
  verify(tilted, 4)
  const doubled = cad.build([...rows, feature({ transform: 1, keep: true, x: 45 })])!
  assert.equal(doubled.analytic, null)
  verify(doubled, 0, 4, 2)
  const pair = cad.build(rows, [
    { x: 0, y: 0, z: 0, angle: 0 },
    { x: 50, y: 0, z: 0, angle: 90 },
  ])!
  near(pair.analytic!.volume, base.analytic!.volume * 2)
  verify(pair, 8, 4, 2)
})

test('v1 files preserve radius order and omit the optional field on sharp profiles', () => {
  const rows = [profile, extrusion]
  const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
  assert.deepEqual(doc.features, rows)
  assert.deepEqual(doc.features[1].corner_radii, radii)
  const sharp = cad.build([profile, { ...extrusion, corner_radii: undefined }])!
  const imported = readProject(cad.importStep(cad.step(sharp)))
  near(cad.build(imported.features)!.volume, 1440)
  assert.ok(imported.features.every((row) => row.corner_radii === undefined))
  for (const value of [false, [-1, 0, 0, 0, 0, 0], [2, 1], Array(97).fill(0), ['2', 1, 0, 1, 0, 0]]) {
    assert.throws(() =>
      readProject(JSON.stringify({ ...empty(), features: [profile, { ...extrusion, corner_radii: value }] })),
    )
  }
})

test('corner setback, invalid values, mismatched shape and unsupported derived profiles fail closed', () => {
  for (const corner_radii of [
    [-1, 1, 0, 0, 1, 0],
    [0.00001, 0, 0, 0, 0, 0],
    [1, 2, 3],
    [10, 10, 0, 0, 0, 0],
    [0, 0, 4, 8, 0, 0],
  ])
    assert.throws(() => cad.build([profile, { ...extrusion, corner_radii }]), /prism|fillet/i)
  for (const row of [
    { ...extrusion, nx: 2 },
    { ...extrusion, form: 2 },
    { ...extrusion, shape: 0, profile: 0 },
    { ...profile, corner_radii: radii },
  ])
    assert.throws(() => cad.build([profile, row]))
  const curved = feature({
    sketch: true,
    shape: 4,
    sketch_op: 5,
    reference: 1,
    guide_edge: 1,
    arc_height: -3,
  })
  const source = cad.resolveSketches([profile, curved])[1]
  assert.throws(
    () =>
      cad.build([
        profile,
        curved,
        { ...extrusion, profile: 2, corner_radii: Array(source.path.length).fill(0) },
      ]),
    /prism/i,
  )
  near(cad.build([profile, extrusion])!.analytic!.volume, 6 * (240 + 3 * loss))
})

test('a cornered profile can cut stock and a circular tool can cut a cornered base', () => {
  const stock = feature({ width: 50, length: 48, depth: 5 })
  const cutter = { ...extrusion, profile: 2, cut: true, through: true }
  const window = cad.build([stock, profile, cutter])!
  const base = cad.build([profile, extrusion])!
  near(window.volume, 50 * 48 * 5 - (base.volume * 5) / 6, 1e-6)
  verify(window, 0, 0)
  const drilled = cad.build([
    profile,
    extrusion,
    feature({ shape: 1, width: 3, x: 4, y: 4, cut: true, through: true }),
  ])!
  near(drilled.volume, base.volume - 6 * 64 * 2.25 * Math.sin(Math.PI / 64), 1e-6)
  verify(drilled, 0, 0)
})
