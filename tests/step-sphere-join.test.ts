import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { feature, readProject, empty } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const first = feature({ shape: 7, width: 20, x: 3, y: -2, z: -10 })
const tool = feature({ shape: 7, width: 16, x: -3, y: 6, z: -4 })
const text = (p: Part) => new TextDecoder().decode(cad.step(p))
const read = (s: string) => readProject(cad.importStep(new TextEncoder().encode(s)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
function same(a: Part, b: Part) {
  assert.equal(a.topology.shells, b.topology.shells)
  assert.equal(a.topology.euler, b.topology.euler)
  const m = a.analytic!,
    n = b.analytic!
  near(m.volume, n.volume)
  near(m.area, n.area)
  m.centroid.forEach((v, i) => near(v, n.centroid[i]))
}

test('inclined sphere seams retain both contact circles and an editable saved tool', () => {
  for (const operation of ['union', 'intersection', 'cut'] as const)
    for (const kind of ['fillet', 'chamfer'] as const) {
      const before = cad.combine([first], [tool], operation, { kind, distance: 1 })
      const reordered = text(before).replace(
        /(CLOSED_SHELL\('',\()([#\d,]+)/,
        (_, prefix, ids) => prefix + ids.split(',').reverse().join(','),
      )
      const doc = read(reordered)
      const rows = readProject(JSON.stringify(doc)).features
      assert.equal(rows[1].shell_kind, 24)
      assert.equal(rows[1].seam_kind, kind === 'fillet' ? 1 : 2)
      assert.equal(rows[1].operand?.features[0].shape, 7)
      assert.equal(rows[1].cut, operation === 'cut')
      assert.equal(rows[1].intersect, operation === 'intersection')
      near(rows[1].seam_size!, 1)
      same(before, cad.build(rows)!)
      rows[1].seam_size = 0.75
      const edited = cad.build(rows)!
      same(edited, cad.combine([first], [tool], operation, { kind, distance: 0.75 }))
      same(edited, cad.build(read(text(edited)).features)!)
    }
})

test('a radial sphere setback recovers a planar annulus instead of a zero-length conical bridge', () => {
  const phase = Math.asin(1 / 20) + Math.asin(1 / 16)
  const alpha = Math.atan2(8 * Math.sin(phase), 10 - 8 * Math.cos(phase))
  const d = 10 * Math.cos(alpha) + 8 * Math.cos(alpha + phase)
  const before = cad.combine([first], [{ ...first, width: 16, x: 3 + d, z: -8 }], 'cut', {
    kind: 'chamfer',
    distance: 1,
  })
  const src = text(before)
  assert.match(src, /=PLANE\(/)
  same(before, cad.build(read(src).features)!)
  assert.throws(() => read(src.replace('FACE_BOUND(', 'FACE_OUTER_BOUND(')), /STEP/)
})

test('STEP rejects broken torus patches, incompatible cone supports and changed spherical setbacks', () => {
  const fillet = text(cad.combine([first], [tool], 'union', { kind: 'fillet', distance: 1 }))
  const bevel = text(cad.combine([first], [tool], 'union', { kind: 'chamfer', distance: 1 }))
  for (const [src, bad] of [
    [fillet, fillet.replace(/(TOROIDAL_SURFACE\('',#\d+,)[^,]+/, '$1 7.')],
    [fillet, fillet.replace(/(TOROIDAL_SURFACE\('',#\d+,[^,]+,)[^)]+/, '$1 0.5')],
    [fillet, fillet.replace('#63,.F.', '#63,.T.')],
    [fillet, fillet.replace('#88,#89', '#88,#88')],
    [fillet, fillet.replace('#68,.T.', '#68,.F.')],
    [bevel, bevel.replace(/(CONICAL_SURFACE\('',#\d+,[^,]+,)[^)]+/, '$1 0.1')],
    [bevel, bevel.replace('#86,#87', '#87')],
    [bevel, bevel.replace('#68,.F.', '#68,.T.')],
  ]) {
    assert.notEqual(src, bad)
    assert.throws(() => read(bad), /STEP/)
  }
})

test('a finished sphere pair remains a shared source through a product assembly', () => {
  const source = cad.combine([first], [tool], 'cut', { kind: 'fillet', distance: 1 })
  const doc = {
    ...empty(),
    start_in_assembly: true,
    features: read(text(source)).features,
    instances: [
      { x: 21, y: -11, z: 4, angle: 18, angle_y: 39 },
      { x: -19, y: 1, z: 8, angle: 60, angle_x: 34 },
    ],
  }
  const before = cad.build(doc.features, doc.instances)!
  const after = readProject(cad.importStepAssembly(cad.assemblyStep(doc)))
  assert.deepEqual(
    after.instances.map((i) => i.component),
    [1, 1],
  )
  assert.equal(after.components![0].features[1].seam_kind, 1)
  same(before, cad.build(after.features, after.instances, after.components)!)
})
