import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const project = () => readProject(new TextDecoder().decode(gallery.read(451, 3)))

test('blank, cut list and individual STEP use the same cope after a support edit', () => {
  const doc = project()
  assert.equal(doc.name, 'Coped column tie')
  const [column, tie] = doc.features
  for (const [wall, stock, volume] of [[2, 29, 1680], [3, 28.5, 1602]]) {
    column.thickness = wall
    const report = engine.weldment(doc.features, 1, 'Steel')
    assert.equal(report.cope, 1)
    assert.equal(report.stock, stock)
    assert.ok(Math.abs(report.rows[0].volume - volume) < 1e-6)
    assert.ok(Math.abs(report.mass - volume * 0.00785) < 1e-6)
    assert.equal(report.csv.trim().split('\n')[1].split(',').at(-1), '1')
    const file = engine.weldmentStep(doc.features, 1, 1)
    const part = engine.build(readProject(engine.importStep(file)).features)!
    assert.equal(part.topology.shells, 1)
    assert.equal(part.topology.euler, 2)
    assert.ok(Math.abs(part.volume - volume) < 1e-6)
  }
  tie.reference_b = 2
  assert.throws(() => readProject(JSON.stringify(doc)))
  tie.reference_b = 1
  column.shell_kind = 0
  assert.throws(() => readProject(JSON.stringify(doc)))
})
