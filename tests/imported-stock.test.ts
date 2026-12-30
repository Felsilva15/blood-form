import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { empty, feature, readProject, type Feature } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const open = (id: number) => readProject(cad.importStep(gallery.read(id, 1)))
const save = (f: Feature) => readProject(JSON.stringify({ ...empty(), features: [f] }))
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

test('faceted STEP stock saves the original corners and regenerates from dimensions and placement', () => {
  for (const id of [45, 103, 397, 438]) {
    const doc = open(id)
    assert.equal(doc.features.length, 1)
    const f = doc.features[0]
    assert.equal(f.shell_kind, 50)
    const saved = save(f)
    assert.deepEqual(doc.features, saved.features)
    const original = cad.build([f])!
    const moved = {
      ...f,
      parameters: 'width = ' + String(2 * f.width) + '\nx = ' + String(f.x + 7) + '\nz = -12',
    }
    const resolved = cad.resolveParameters([moved])
    assert.equal(resolved[0].width, 2 * f.width)
    assert.deepEqual(resolved[0].facets, f.facets)
    const edited = cad.build([moved])!
    near(edited.volume, 2 * original.volume)
    near(edited.centroid[0], f.x + 7 + 2 * (original.centroid[0] - f.x))
    near(edited.centroid[2], original.centroid[2] - f.z - 12)
    const replay = cad.build(readProject(cad.importStep(cad.step(edited))).features)!
    near(replay.area, edited.area)
    near(replay.volume, edited.volume)
    const rotated = cad.build([
      f,
      feature({ transform: 1, dir_x: 3, dir_y: 2, dir_z: 4, angle: 47, x: 6, y: 7, z: 8 }),
    ])!
    near(rotated.area, original.area)
    near(rotated.volume, original.volume)
  }
})

test('the survey marker base presses as one planar face after STEP exchange', () => {
  const source = open(438).features
  const part = cad.build(source)!
  near(part.volume, 13824)
  const applied = cad.build([...source, feature({ shell_kind: 39, face: 1, reference: 1, thickness: 2 })])!
  near(applied.volume, 13824 + 48 * 36 * 2)
  const reloaded = readProject(cad.importStep(cad.step(applied)))
  near(cad.build(reloaded.features)!.volume, applied.volume)
})

test('invalid stock data fails at storage or kernel replay without falling back to a rectangular primitive', () => {
  const f = open(438).features[0]
  const body = f.facets!
  for (const facets of [
    undefined,
    null,
    {},
    { vertices: body.vertices, indices: null },
    { ...body, vertices: body.vertices.slice(1) },
    ...[-1, 0.5, 99, null].map((value) => ({ ...body, indices: [value, ...body.indices.slice(1)] })),
    { ...body, indices: Array(59997).fill(1) },
  ]) {
    assert.throws(() => save({ ...f, facets } as Feature))
  }
  assert.throws(() => save({ ...f, shell_kind: 0 }))
  for (const indices of [
    body.indices.slice(3),
    body.indices.slice().reverse(),
    [...body.indices, ...body.indices.slice(0, 3)],
  ]) {
    const bad = save({ ...f, facets: { ...body, indices } })
    assert.throws(() => cad.build(bad.features), /boundary/)
  }
  near(cad.build([f])!.volume, 13824)
})
