import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const base = feature({ width: 40, length: 20, depth: 10 })
const plane = feature({ datum: 1, support: 2, z: 4 })
const divide = feature({
  name: 'Split face',
  shell_kind: 44,
  opening_faces: [{ reference: 1, face: 1 }],
  dir_x: 1,
  dir_z: 0,
})
const press = feature({ shell_kind: 39, reference: 3, face: 1, thickness: 3 })
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))

function body(features: Feature[]) {
  const part = cad.build(doc(features).features)!
  assert.equal(part.topology.shells, 1)
  const step = new TextDecoder().decode(cad.step(part))
  assert.match(step, /MANIFOLD_SOLID_BREP/)
  assert.doesNotMatch(step, /NaN|Infinity/)
  assert.equal(cad.stl(part).length, 84 + (part.mesh.triVerts.length * 50) / 3)
  return part
}

test('a construction plane and a side wall give the same two regions at the same offset', () => {
  for (const row of [
    { ...divide, reference: 2 },
    { ...divide, reference: 1, face: 14, thickness: -16 },
    { ...divide, parameters: 'thickness = 4' },
  ]) {
    const split = body([base, plane, row])
    near(split.volume, 8000)
    near(split.area, 2800)
    for (const [i, x] of [12, -8].entries()) {
      const key = 129 + 64000 * 2 + i + 1
      assert(split.mesh.faceKeys.includes(key))
      near(split.frames.get(key)!.origin[0], x)
    }
    assert(!split.frames.has(130))
    near(body([base, plane, row, press]).volume, 8960)
    const pad = feature({ sketch: true, width: 4, length: 6, face: 2, reference: 3 })
    near(body([base, plane, row, pad, feature({ profile: 4, depth: 2 })]).volume, 8048)
  }
})

test('splits preserve analytic measures, then a projected profile becomes a local cut', () => {
  const cylinder = feature({ shape: 1, width: 40, depth: 10 })
  const split = body([cylinder, divide])
  near(split.analytic!.volume, Math.PI * 4000)
  near(split.analytic!.area, Math.PI * 1200)
  const sketch = feature({ sketch: true, shape: 1, width: 8 })
  const lowered = body([base, sketch, { ...divide, reference: 2 }, { ...press, thickness: -2 }])
  near(lowered.volume, 8000 - 2 * 64 * 16 * Math.sin(Math.PI / 64))
})

test('a line, tangent arc, cubic and spatial guide divide a cap along the sketch or supplied normal', () => {
  const p = (x: number, y: number, z = 0) => ({ x, y, z })
  for (const guide of [
    feature({ datum: 39, rail: [p(-6, 0), p(6, 0)] }),
    feature({ datum: 40, rail: [p(-12, -1), p(0, 2), p(12, -1)] }),
    feature({ datum: 41, rail: [p(-24, 1), p(-8, 6), p(8, -6), p(24, -1)] }),
    feature({ datum: 23, rail: [p(8, 2, 1), p(14, 3, 4), p(24, -1, 2)] }),
  ]) {
    const tool = { ...divide, reference: 2, dir_x: 0, dir_z: 1 }
    const a = body([base, guide, tool, press])
    const b = body([base, guide, tool, { ...press, face: 2 }])
    assert(a.volume > 8000 && b.volume > 8000)
    near(a.volume + b.volume, 18400)
    if (guide.datum === 39 || guide.datum === 41) near(a.volume, 9200)
  }
})

test('suppressed dividers skip descendants and editing or deleting links cannot silently retarget them', () => {
  const row = { ...divide, reference: 2 }
  const blocked = body([base, { ...plane, hidden: true }, row, press])
  near(blocked.volume, 8000)
  assert.deepEqual([...blocked.inactive], [2, 3])
  const part = doc([base, plane, row, press])
  for (const i of [0, 1, 2]) assert.throws(() => removeFeature(part, i), /dependent/)
  for (const opening_faces of [
    [],
    [{ reference: 0, face: 1 }],
    [{ reference: 2, face: 1 }],
    [
      { reference: 1, face: 1 },
      { reference: 1, face: 1 },
    ],
  ]) {
    const bad = { ...divide, opening_faces }
    assert.throws(() => doc([base, bad]))
    assert.throws(() => cad.build([base, bad]))
  }
  for (const delta of [
    { reference: 2 },
    { dir_x: 0 },
    { thickness: 20 },
    { thickness: -21 },
    { face: 4 },
    { dir_x: 0, dir_z: 1 },
    { keep: true },
    { symmetric: true },
    { open_face: 1 },
  ]) {
    assert.throws(() => cad.build([base, { ...divide, ...delta }]), /connected regions/)
  }
})
