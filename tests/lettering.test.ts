import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ name: 'Plate', width: 100, length: 42, depth: 12 })
const words = feature({
  name: 'Legend',
  shell_kind: 13,
  face: 1,
  reference: 1,
  lettering: 'ITF',
  length: 7,
  depth: 2,
})
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, x + ' != ' + y)
test('stencil letters are editable solid relief on a chosen planar face', () => {
  const doc = readProject(JSON.stringify({ ...empty(), features: [plate, words] }))
  const p = cad.build(doc.features)!
  near(p.volume, 50400 + (11 + 11 + 14) * 2)
  near(p.box.max[2], 14)
  assert.equal(p.topology.euler, 2)
  assert.equal(p.topology.shells, 1)
  assert.ok(new TextDecoder().decode(cad.step(p)).includes('ADVANCED_FACE'))
  assert.equal(cad.stl(p).length, 84 + (50 * p.mesh.triVerts.length) / 3)
  const recessed = cad.build([plate, { ...words, cut: true, angle: 21, lettering: 'itf' }])!
  near(recessed.volume, 50400 - 72)
  near(recessed.box.max[2], 12)
  const side = cad.build([plate, { ...words, face: 13, length: 3.5 }])!
  near(side.volume, 50418)
  assert.throws(() => removeFeature(doc, 0))
})
test('all supported glyphs are usable on a single shell and have open stencil counters', () => {
  for (const lettering of ['ABCDEFGH', 'IJKLMNOP', 'QRSTUVWX', 'YZ012345', '6789-./+', 'BF 2026']) {
    const p = cad.build([plate, { ...words, lettering }])!
    assert.equal(p.topology.euler, 2, lettering)
    assert.equal(p.topology.shells, 1, lettering)
    assert.ok(p.volume > 50400)
    assert.ok(cad.step(p).length > 512)
  }
})
test('text refuses missing glyphs, oversize, clipped footprints, open floors and invalid links', () => {
  for (const patch of [
    { lettering: '' },
    { lettering: '  ' },
    { lettering: '±' },
    { lettering: 'A'.repeat(17) },
    { length: 0 },
    { offset_x: 49 },
    { face: 0 },
    { reference: 0 },
    { cut: true, depth: 12 },
    { nx: 2 },
    { shape: 1 },
  ]) {
    assert.throws(() => cad.build([plate, { ...words, ...patch }]))
  }
  const bore = feature({ width: 2, length: 2, through: true, cut: true })
  assert.throws(() => cad.build([plate, bore, { ...words, lettering: 'I' }]))
  assert.equal(cad.build([{ ...plate, hidden: true }, words]), null)
  near(cad.build([plate, { ...words, hidden: true }])!.volume, 50400)
  assert.throws(() => cad.build([feature({ lettering: 'A' })]))
})
