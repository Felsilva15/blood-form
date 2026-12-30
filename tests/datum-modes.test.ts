import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const helix = feature({ datum: 22, width: 40, pitch: 20, turns: 1.5 })
const rail = feature({
  datum: 23,
  rail: [
    { x: 0, y: 0, z: 20 },
    { x: 30, y: 0, z: 20 },
    { x: 30, y: 20, z: 40 },
  ],
})
const sheet = feature({ datum: 27, profiles: [1], depth: 20, dir_x: 1, dir_z: 0 })
const mixed: Partial<Feature>[] = [
  { thickness: 25 },
  { open_face: 5 },
  { factor: 2 },
  { pivot_x: 3 },
  { support_b: 1 },
  { support_c: 2 },
  { edge_fraction: 0.9 },
  { offset_x: 2 },
  { offset_y: 2 },
  { axis_x: 10 },
  { end_scale: 2 },
  { turn_degrees: 20 },
  { shape: 2 },
  { radius: 3 },
]
function reload(features: Feature[]) {
  return readProject(JSON.stringify({ ...empty(), features })).features
}
test('spatial curves reject mixed shell and transform fields before replay and DXF export', () => {
  const guide = reload([helix])
  assert.equal(cad.build(guide), null)
  assert.match(new TextDecoder().decode(cad.curveDxf(guide, 0)), /POLYLINE/)
  for (const extra of [...mixed, { dir_y: 1 }]) {
    const fs = reload([{ ...helix, ...extra }])
    assert.throws(() => cad.build(fs), JSON.stringify(extra))
    assert.throws(() => cad.curveDxf(fs, 0), JSON.stringify(extra))
  }
})
test('directed surface extrudes retain the workbench defaults and reject foreign fields on STEP export', () => {
  const rows = reload([rail, sheet])
  assert.equal(cad.build(rows), null)
  assert.match(new TextDecoder().decode(cad.sheetStep(rows, 1)), /OPEN_SHELL/)
  for (const extra of mixed) {
    const fs = reload([rail, { ...sheet, ...extra }])
    assert.throws(() => cad.build(fs), JSON.stringify(extra))
    assert.throws(() => cad.sheetStep(fs, 1), JSON.stringify(extra))
  }
})
