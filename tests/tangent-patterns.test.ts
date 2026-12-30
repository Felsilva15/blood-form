import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const triangle = feature({
  sketch: true,
  shape: 4,
  width: 12,
  length: 9,
  x: 6,
  y: 4.5,
  path: [
    { x: 0, y: 0 },
    { x: 12, y: 0 },
    { x: 0, y: 9 },
  ],
})
const two = feature({
  sketch: true,
  shape: 1,
  sketch_op: 16,
  reference: 1,
  reference_b: 1,
  guide_edge: 1,
  link_edge: 3,
  radius: 3,
})
const three = feature({
  sketch: true,
  shape: 1,
  sketch_op: 17,
  reference: 1,
  reference_b: 1,
  reference_c: 1,
  guide_edge: 1,
  link_edge: 2,
  target_edge: 3,
})
const pattern = feature({ sketch: true, shape: 1, sketch_op: 4, nx: 2, dx: 20, reference: 2 })

test('suppressing a contact prevents both the circle and its pattern from exporting placeholder geometry', () => {
  for (const source of [two, three]) {
    const fs = readProject(JSON.stringify({ ...empty(), features: [triangle, source, pattern] })).features
    for (const i of [0, 1]) {
      fs[i].hidden = true
      const profiles = cad.resolveSketches(fs)
      for (const row of profiles.slice(1)) {
        assert.equal(row.hidden, true)
        assert.throws(() => cad.dxf(row))
        assert.throws(() => cad.svg(row))
      }
      fs[i].hidden = false
      const restored = cad.resolveSketches(fs)[2]
      assert.equal(restored.width, 6)
      assert.equal(new TextDecoder().decode(cad.dxf(restored)).match(/\nCIRCLE\n/g)?.length, 2)
      assert.equal(new TextDecoder().decode(cad.svg(restored)).match(/<circle /g)?.length, 2)
    }
  }
})

test('a hidden pattern with a real profile still has its original export dimensions', () => {
  for (const source of [two, three]) {
    const row = cad.resolveSketches([triangle, source, { ...pattern, hidden: true }])[2]
    assert.equal(row.width, 6)
    assert.match(new TextDecoder().decode(cad.svg(row)), /r="3.0"/)
  }
  const row = cad.resolveSketches([
    feature({ sketch: true, shape: 1, hidden: true, width: 10 }),
    { ...pattern, reference: 1 },
  ])[1]
  assert.equal(row.width, 10)
  assert.match(new TextDecoder().decode(cad.svg(row)), /r="5.0"/)
})
