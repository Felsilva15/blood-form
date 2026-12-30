import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const load = (id: number) => readProject(new TextDecoder().decode(gallery.read(id, 3)))

test('a scaled miter has matching landings, retains sharp turns and rejects impossible shoulders', () => {
  const doc = load(449)
  assert.equal(doc.name, 'Reducing miter elbow')
  const elbow = doc.features[1]
  assert.equal(elbow.reducer, true)
  const result = engine.build(doc.features)!
  assert.equal(result.topology.euler, 2)
  assert.ok(Math.abs(result.volume - 3960) < 1e-6)
  elbow.rail[0].scale = 1
  elbow.rail[1].scale = 1
  assert.ok(Math.abs(engine.build(doc.features)!.volume - 4320) < 1e-6)
  elbow.rail[0].scale = 0.5
  elbow.rail[0].z = 3
  elbow.rail[1].z = 3
  assert.throws(() => engine.build(doc.features))
  elbow.form = 5
  assert.throws(() => readProject(JSON.stringify(doc)))
})

test('the reflex corner remains absent at every intermediate section', () => {
  const doc = load(448)
  assert.equal(doc.name, 'Stepped corner adapter')
  const rows = doc.features
  for (const h of [0.05, 1.5, 7, 12, 18, 100]) {
    rows[1].z = h
    const result = engine.build(rows)!
    assert.equal(result.topology.euler, 2)
    assert.ok(Math.abs(result.volume - (1792 * h) / 12) < 1e-6)
  }
  rows[1].angle = 0.0001
  assert.throws(() => engine.build(rows))
})
