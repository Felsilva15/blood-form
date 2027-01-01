import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
const engine = await startEngine(await readFile('src/bloodform.wasm'))
const sample = JSON.parse(await readFile('examples/cam/indexed.json', 'utf8'))

test('perpendicular and oblique bores share centered stock', () => {
  const run = (value: unknown) => engine.workcellCam(JSON.stringify(value))
  const report = run(sample)
  const exact = 40 * Math.PI * 2.5 ** 2 - (16 * 2.5 ** 3) / 3
  assert.ok(report.lower <= exact && report.upper >= exact)
  assert.equal(report.cuts[0] + report.cuts[1], report.removed)
  assert.equal(report.moves.length, 14)
  const tilt = { x: 0, y: 0, z: 10, b: 30, c: 20, depth: 8 }
  const angle = run({ ...sample, cuts: [tilt] })
  const expected = Math.PI * 2.5 ** 2 * 8
  assert.ok(angle.lower <= expected && angle.upper >= expected)
  assert.throws(() => run({ ...sample, cuts: [tilt, tilt] }), /misses/)
  assert.throws(() => run({ ...sample, clamp: 1 }))
  assert.throws(() => run({ ...sample, cuts: [{ ...tilt, b: 95 }] }), /limit/)
  assert.throws(() => run({ ...sample, reach: 20 }), /Holder/)
})
