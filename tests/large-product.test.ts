import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'
import { plateStack } from './large-product-fixture.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const stack = plateStack()
const model = engine.build(stack.features, stack.instances, stack.components)!
const product = engine.assemblyStep(stack)
const flat = engine.step(model)
test('large STEP assemblies recover all sources and occurrences in graph and flat files', () => {
  for (const data of [product, flat]) {
    assert(data.length > 1_000_000, 'bytes ' + data.length)
    assert(new TextDecoder().decode(data).split('\n#').length > 24_000)
    for (const open of data === product
      ? [engine.importStepAssembly, engine.importStep]
      : [engine.importStep]) {
      const json = open(data)
      assert(new TextEncoder().encode(json).length <= 1_000_000)
      const doc = readProject(json)
      assert.equal(doc.instances.length, 4)
      assert.equal(doc.components?.length, 4)
      assert.equal(doc.start_in_assembly, true)
      const body = engine.build(doc.features, doc.instances, doc.components)!
      assert.equal(body.topology.shells, 4)
      assert.equal(body.topology.euler, model.topology.euler)
      assert(Math.abs(body.volume - model.volume) < 1e-6)
      assert(Math.abs(body.area - model.area) < 1e-6)
      body.centroid.forEach((p, i) => assert(Math.abs(p - model.centroid[i]) < 1e-7))
    }
  }
  assert.throws(() => engine.importStepAssembly(flat), /STEP/)
})
test('expanded STEP graph still rejects lost ownership, record abuse and oversized input', () => {
  const original = new TextDecoder().decode(product)
  const broken = [
    original.replace(/CLOSED_SHELL\('',\(#\d+,/, "CLOSED_SHELL('',("),
    original.replace(
      /NEXT_ASSEMBLY_USAGE_OCCURRENCE\('[^']*','','',#\d+,#\d+/,
      "NEXT_ASSEMBLY_USAGE_OCCURRENCE('a','','',#9,#999999",
    ),
    original.replace(
      'DATA;',
      'DATA;' + Array.from({ length: 32_000 }, (_, i) => '#' + (100_000 + i) + '=POINT();').join(''),
    ),
    original.padEnd(3_000_001),
    new TextDecoder().decode(engine.step(engine.build([feature({})])!)).padEnd(1_000_001),
  ]
  for (const invalid of broken) {
    assert.notEqual(invalid, original)
    const encoded = new TextEncoder().encode(invalid)
    assert.throws(() => engine.importStep(encoded), /STEP/)
    assert.throws(() => engine.importStepAssembly(encoded), /STEP/)
  }
})
