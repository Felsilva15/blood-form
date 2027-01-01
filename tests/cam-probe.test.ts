import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
const engine = await startEngine(await readFile('src/bloodform.wasm'))
const sample = JSON.parse(await readFile('examples/cam/probe.json', 'utf8'))

test('a simulated setter reports bias without ever applying compensation', () => {
  const run = (patch: object) => engine.probeCam(JSON.stringify({ ...sample, ...patch }))
  const plate = run({})
  assert.equal(plate.moves.length, 6)
  assert.equal(plate.records.length, 2)
  assert.ok(plate.records.every((q) => Math.abs(q.delta - 0.03) < 1e-7))
  const tool = run({ mode: 'setter', bias: 0.04 })
  assert.equal(tool.within, false)
  assert.equal(tool.applied, false)
  assert.equal(tool.qualified, false)
  assert.equal(tool.records[0].state, 'offset limit')
  assert.throws(() => run({ bias: 0.5 }), /Early/)
  assert.throws(() => run({ bias: -0.4 }), /Missed/)
  assert.throws(() => run({ apply: true }))
  assert.throws(() => run({ units: 'inch' }))
  assert.throws(() => run({ sites: [{ ...sample.sites[0], x: 0 }] }), /edge/)
  assert.throws(() => run({ fixtures: [{ x: 14, y: 3, z: 4, width: 2, length: 6, height: 3 }] }), /traverse/)
})
