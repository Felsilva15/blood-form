import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const encode = (text: string) => new TextEncoder().encode(text)
const text = (rows: Feature[]) => new TextDecoder().decode(cad.step(cad.build(rows)!))
const read = (data: string) => readProject(cad.importStep(encode(data))).features
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-7, x + ' vs ' + y)
const shell = (data: string) => data.match(/CLOSED_SHELL\('',\(([^)]+)\)\)/)![1]

function exchange(rows: Feature[]) {
  const before = cad.build(rows)!
  const data = text(rows)
  const ids = shell(data)
  const imported = read(data.replace(ids, ids.split(',').reverse().join(',')))
  for (const model of [imported, read(text(imported))]) {
    const after = cad.build(model)!
    assert.deepEqual(after.topology, before.topology)
    near(after.volume, before.volume)
    near(after.area, before.area)
    for (let i = 0; i < 3; i++) {
      near(after.centroid[i], before.centroid[i])
      near(after.box.min[i], before.box.min[i])
      near(after.box.max[i], before.box.max[i])
    }
    const saved = JSON.stringify({ ...empty(), features: model })
    assert.equal(JSON.stringify(readProject(saved)), saved)
  }
  return imported
}

const placement = feature({ transform: 1, angle: 53, dir_x: 3, dir_y: -8, dir_z: 4, x: -94, y: 70, z: 12 })
const outline = feature({
  sketch: true,
  shape: 4,
  width: 28,
  length: 22,
  x: 5,
  y: 3,
  z: -7,
  angle: 37,
  path: [
    { x: 0, y: 0 },
    { x: 28, y: 0 },
    { x: 28, y: 11 },
    { x: 14, y: 11 },
    { x: 14, y: 22 },
    { x: 0, y: 22 },
  ],
})
const loft = feature({ profile: 1, form: 3, end_scale: 0.7, depth: 18, offset_x: -6, offset_y: 4 })

test('oblique and tapered concave sections recover an editable sweep or loft in the sketch frame', () => {
  const area = 28 * 22 - 14 * 11
  for (const end_scale of [0.7, 1, 1.2]) {
    const form = end_scale === 1 ? 2 : 3
    const rows = exchange([outline, { ...loft, form, end_scale }, placement])
    const operation = rows.at(-1)!
    assert.equal(operation.form, form)
    near(operation.end_scale, end_scale)
    operation.depth = 21
    near(cad.build(rows)!.volume, (area * 21 * (1 + end_scale + end_scale ** 2)) / 3)
  }
})

test('successive untwisted planes retain station heights and offsets after reordering shell faces', () => {
  const stations = [
    { x: 3, y: 0, z: 10, scale: 2, angle: 0 },
    { x: 7, y: 2, z: 18, scale: 0.5, angle: 0 },
  ]
  const rows = exchange([
    feature({ sketch: true, width: 4, length: 2 }),
    feature({ profile: 1, form: 5, rail: stations }),
  ])
  assert.equal(rows[1].form, 5)
  for (const [i, s] of stations.entries()) {
    const actual = rows[1].rail[i]
    near(actual.x, s.x)
    near(actual.y, s.y)
    near(actual.z, s.z)
    near(actual.scale ?? 1, s.scale)
  }
})

test('draft angle remains independent of straight windows and blind floors on tilted stock', () => {
  for (const draft of [-10, 12]) {
    const rows = exchange([
      feature({ sketch: true, width: 54, length: 36, angle: 12 }),
      feature({ profile: 1, depth: 9, draft }),
      feature({ cut: true, through: true, width: 6, length: 9, x: -7 }),
      feature({ cut: true, width: 7, length: 5, x: 7, z: 9, depth: 3 }),
      placement,
    ])
    const taper = rows.find((f) => f.draft !== 0)!
    near(taper.draft, draft)
    assert.equal(rows.filter((f) => f.cut).length, 2)
    taper.draft = 0
    near(cad.build(rows)!.volume, 54 * 36 * 9 - 6 * 9 * 9 - 7 * 5 * 3)
  }
})

test('a missing wall, duplicated face, changed normal or unmatched edge prevents transition recovery', () => {
  for (const data of [
    text([outline, loft]),
    text([feature({ sketch: true }), feature({ profile: 1, draft: 3 })]),
  ]) {
    const list = shell(data)
    const ids = list.split(',')
    for (const malformed of [
      ...ids.map((id) => data.replace(list, ids.filter((v) => v !== id).join(','))),
      data.replace(list, [ids[0], ...ids.slice(0, -1)].join(',')),
      data.replace(/(ADVANCED_FACE\('',\([^()]+\),#\d+,\.)[TF]/, (_, p) => p + (_.endsWith('T') ? 'F' : 'T')),
      data.replace(/(ORIENTED_EDGE\('',\*,\*,)#\d+/, '$1#999999'),
    ]) {
      assert.notEqual(malformed, data)
      assert.throws(() => read(malformed), /STEP/)
    }
  }
})

test('two occurrences of a perforated loft survive flat and structured assembly imports', () => {
  const station = feature({
    profile: 1,
    form: 5,
    rail: [
      { x: 3, y: 1, z: 10, scale: 1.5, angle: 0 },
      { x: 6, y: 2, z: 18, scale: 0.7, angle: 0 },
    ],
  })
  const features = [
    feature({ sketch: true, width: 50, length: 30, x: 12, y: 8, z: 4 }),
    station,
    feature({ width: 5, length: 4, x: 9, y: 6, cut: true, through: true }),
  ]
  const instances = [
    { x: -40, y: 0, z: 1, angle: 0 },
    { x: 40, y: 0, z: 2, angle: 90 },
  ]
  const doc = { ...empty(), start_in_assembly: true, features, instances }
  const pair = cad.build(features, instances)!
  const product = cad.assemblyStep(doc)
  const flat = cad.step(pair)
  for (const data of [cad.importStep(flat), cad.importStep(product), cad.importStepAssembly(product)]) {
    const imported = readProject(data)
    const model = cad.build(imported.features, imported.instances, imported.components, imported.material)!
    assert.equal(model.topology.shells, 2)
    assert.equal(model.topology.euler, 0)
    near(model.volume, pair.volume)
    near(model.area, pair.area)
    model.centroid.forEach((v, i) => near(v, pair.centroid[i]))
    assert.ok(imported.components!.every((part) => part.features.some((f) => f.form === 5)))
  }
})
