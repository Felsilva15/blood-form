import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const load = (src: string) => readProject(cad.importStep(new TextEncoder().encode(src)))
const step = (fs: Feature[]) => new TextDecoder().decode(cad.step(cad.build(fs)!))
const tube = feature({ shape: 8, width: 46, length: 20, depth: 28 })
const dress = (edge: number, fillet: boolean, d: number) =>
  feature({ dress: fillet ? 1 : 2, reference: 1, edge, radius: fillet ? d : 0, bevel: fillet ? 0 : d })
const pose = feature({ transform: 1, dir_x: 5, dir_y: 3, dir_z: -2, angle: 71, x: 30, y: -10, z: 16 })
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1e-7, a + ' vs ' + b)
const compare = (before: Feature[], after: Feature[]) => {
  const a = cad.build(before)!.analytic!,
    b = cad.build(after)!.analytic!
  close(a.area, b.area)
  close(a.volume, b.volume)
  a.centroid.forEach((x, i) => close(x, b.centroid[i]))
}
test('STEP tube edges retain independent fillets and bevels after an oblique placement and face reordering', () => {
  for (const mask of [0, 1, 3, 5, 6, 8, 10, 14, 15]) {
    const cuts = [301, 302, 303, 304].map((edge, k) => dress(edge, !!((1 << k) & mask), 1 + k / 4))
    const original = [tube, ...cuts, pose]
    const src = step(original)
    const reversed = src.replace(
      /CLOSED_SHELL\('',\(([^)]+)\)\)/,
      (_, keys) => "CLOSED_SHELL('',(" + keys.split(',').reverse().join(',') + '))',
    )
    const rows = load(reversed).features
    compare(original, rows)
    assert.equal(rows[0].shape, 8)
    for (const c of cuts) {
      const back = rows.find((t) => t.edge === c.edge)!
      assert.equal(back.dress, c.dress)
      close(back.radius + back.bevel, c.radius + c.bevel)
    }
    rows[0].width = 52
    compare([{ ...tube, width: 52 }, ...cuts, pose], rows)
    compare(rows, load(step(rows)).features)
  }
})

test('both open ends of a rotated annular channel keep editable shell thickness and pose', () => {
  for (const open_face of [1, 2]) {
    const shell = feature({ shell_kind: 2, open_face, thickness: 2 })
    const original = [tube, shell, pose]
    const rows = load(step(original)).features
    compare(original, rows)
    assert.equal(rows[1].shell_kind, 2)
    assert.equal(rows[1].open_face, open_face)
    rows[1].thickness = 3.25
    compare([tube, { ...shell, thickness: 3.25 }, pose], rows)
  }
})

test('an invalid rim support, reversed quarter arc, missing patch or wrong angle cannot be treated as straight stock', () => {
  const src = step([tube, dress(301, true, 2), dress(304, false, 1)])
  for (const bad of [
    src.replace(/(TOROIDAL_SURFACE\('',#\d+,)[^)]+/, '$1 20.0,2.0'),
    src.replace(/(CONICAL_SURFACE\('',#\d+,[^,]+,)[^)]+/, '$1 0.75'),
    src.replace(/(TOROIDAL_SURFACE[^;]+;[\s\S]*?EDGE_CURVE[^;]+,)\.T\./, '$1.F.'),
    src.replace(/(CLOSED_SHELL\('',\()#\d+,/, '$1'),
    src.replace(/(TOROIDAL_SURFACE[^;]+;[\s\S]*?ADVANCED_FACE[^;]+,)\.T\./, '$1.F.'),
  ]) {
    assert.notEqual(bad, src)
    assert.throws(() => load(bad), /STEP/)
  }
})
