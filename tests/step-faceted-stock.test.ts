import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, x + ' vs ' + y)

const shaft = feature({ shape: 1, width: 20, length: 20, depth: 20 })
const tooth = feature({
  shape: 3,
  support: 1,
  sketch: true,
  width: 4,
  length: 2,
  depth: 8,
  sides: 3,
  x: 10,
  y: 4,
})
const thread = feature({ profile: 2, form: 6, pitch: 6, turns: 2, width: 30, length: 20, depth: 8 })
const blended = [
  feature({ shape: 8, width: 20, length: 6, depth: 12 }),
  feature({ dress: 2, edge: 303, bevel: 2, reference: 1 }),
  feature({ dress: 1, edge: 402, radius: 0.5, reference: 2 }),
]
for (const [name, rows] of [
  ['external thread', [shaft, tooth, thread]],
  ['helical groove', [shaft, tooth, { ...thread, cut: true }]],
  ['secondary bore fillet', blended],
] as const)
  test('STEP stock retains oriented panels for the ' + name, () => {
    const before = cad.build([...rows])!
    const bytes = cad.step(before)
    const src = new TextDecoder().decode(bytes)
    const ids = src.match(/CLOSED_SHELL\('',\(([^)]+)\)\)/)![1]
    assert.ok(ids.split(',').length > 896)
    const doc = readProject(cad.importStep(bytes))
    assert.equal(doc.features[0].shell_kind, 50)
    assert.ok(doc.features[0].facets!.indices.length > 9216)
    const saved = readProject(JSON.stringify(doc))
    const after = cad.build(saved.features)!
    const second = cad.build(readProject(cad.importStep(cad.step(after))).features)!
    for (const m of [after, second]) {
      near(m.volume, before.volume)
      near(m.area, before.area)
      assert.deepEqual(m.topology, before.topology)
      m.centroid.forEach((x, i) => near(x, before.centroid[i]))
    }
    const enc = (text: string) => new TextEncoder().encode(text)
    for (const broken of [
      src.replace(/(ORIENTED_EDGE\('',\*,\*,#\d+,\.)[TF]/, (_, p) => p + (_.endsWith('T') ? 'F' : 'T')),
      src.replace(ids, ids.split(',').slice(1).join(',')),
      src.replace(/(ADVANCED_FACE\('',\([^)]*\),#\d+,\.)[TF]/, (_, p) => p + (_.endsWith('T') ? 'F' : 'T')),
    ]) {
      assert.notEqual(broken, src)
      assert.throws(() => cad.importStep(enc(broken)), /STEP/)
    }
  })
