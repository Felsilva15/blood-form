import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const sheets = [
  [20, 12, 4],
  [20, 8, 6],
  [12, 8, 10],
].flatMap(([width, length, z], support) => [
  feature({ name: 'Outline ' + support, sketch: true, width, length, support }),
  feature({ name: 'Outer ' + support, datum: 21, reference: 1 + 3 * support, z }),
  feature({ name: 'Inner ' + support, datum: 21, reference: 1 + 3 * support, z: -z }),
])
const links = [2, 3, 5, 6, 8, 9]
const sew = feature({ name: 'Sew sheets', shell_kind: 16, profiles: links })
test('six planar sheets sew into a closed editable block that accepts later cuts', () => {
  const part = cad.build([...sheets, sew])!
  assert.equal(part.topology.patches, 6)
  assert.equal(part.topology.shells, 1)
  assert.equal(part.topology.euler, 2)
  assert(Math.abs(part.volume - 1920) < 1e-8)
  assert(Math.abs(part.area - 992) < 1e-8)
  assert(part.mesh.source.every((i) => i === 9))
  assert.equal(new TextDecoder().decode(cad.step(part)).match(/=ADVANCED_FACE\(/g)?.length, 6)
  const doc = readProject(JSON.stringify({ ...empty(), features: [...sheets, sew] }))
  assert.throws(() => removeFeature(doc, 2))
  swapFeatures(doc.features, 1, 2)
  assert.deepEqual(doc.features[9].profiles, [3, 2, 5, 6, 8, 9])
  const cut = cad.build([...doc.features, feature({ cut: true, through: true, width: 8, length: 6 })])!
  assert(Math.abs(cut.volume - 1536) < 1e-7)
  assert.equal(cut.topology.euler, 0)
})
test('an inactive source deactivates the sewn feature, while a gap or non-sheet link fails', () => {
  const rows = structuredClone(sheets)
  rows[2].hidden = true
  assert.equal(cad.build([...rows, sew]), null)
  rows[2].hidden = false
  assert.equal(cad.build([...rows, { ...sew, hidden: true }]), null)
  for (const profiles of [links.slice(1), [...links, 2], [...links, 1], [...links, 10], []])
    assert.throws(() => cad.build([...rows, { ...sew, profiles }]))
  for (const mixed of [
    { reference: 1 },
    { through: true },
    { open_face: 1 },
    { thickness: 1 },
    { nx: 2 },
    { draft: 10 },
    { transform: 1 },
    { angle: 15 },
    { cut: true },
    { datum: 1 },
  ]) {
    assert.throws(() => cad.build([...rows, { ...sew, ...mixed }]))
  }
  rows[2].z = -4.01
  assert.throws(() => cad.build([...rows, sew]))
  rows[2].z = -4
  rows[0].shape = 1
  assert.throws(() => cad.build([...rows, sew]))
})
