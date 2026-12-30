import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { startEngine } from '../src/engine.ts'
import { readProject, removeFeature, type Project } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const gallery = await galleryKernel(wasm)
const engine = await startEngine(wasm)
const example = (id: number) => readProject(new TextDecoder().decode(gallery.read(id, 3)))
const reload = (doc: Project) => readProject(JSON.stringify(doc))
const volumes = (doc: Project) =>
  engine
    .bodyReport(doc.features)
    .map((b) => [b.id, Number(b.volume.toFixed(6))])
    .sort(([a], [b]) => a - b)

test('a shared sketch retains its two target identities through resizing, history moves and reload', () => {
  const doc = example(445)
  assert.equal(doc.name, 'Split fixture jaws')
  assert.deepEqual(volumes(doc), [
    [11, 2400],
    [22, 3400],
  ])
  doc.features[0].width = 24
  assert.deepEqual(volumes(doc), [
    [11, 2880],
    [22, 3400],
  ])
  const moved = reload(engine.timeline(doc, [4], { after: 6 }).doc)
  assert.deepEqual(volumes(moved), [
    [11, 2880],
    [22, 3400],
  ])
  assert.equal(moved.features[4].target_body, 22)
  assert.deepEqual(moved.features[3].profiles, [2])
  const flipped = reload(engine.timeline(moved, [1], { after: 2 }).doc)
  assert.deepEqual(flipped.features[2].profiles, [2, 1])
  assert.deepEqual(flipped.features[3].profiles, [1])
  assert.deepEqual(volumes(flipped), [
    [11, 2880],
    [22, 3400],
  ])
  assert.throws(() => removeFeature(flipped, 0))
})

test('a saved aperture mask regenerates after a change and refuses an invalid selection', () => {
  const doc = example(444)
  assert.equal(doc.name, 'Twin aperture mask')
  assert.equal(engine.build(doc.features)!.topology.euler, -2)
  doc.features[0].width = 48
  assert.ok(Math.abs(engine.build(reload(doc).features)!.volume - 5520) < 1e-6)
  doc.features[4].profiles = [2]
  assert.throws(() => engine.build(doc.features))
  doc.features[4].profiles = undefined
  doc.features[2].x = doc.features[1].x
  assert.throws(() => engine.build(doc.features))
  doc.features[3].profiles = [1, 1]
  assert.throws(() => reload(doc))
})
