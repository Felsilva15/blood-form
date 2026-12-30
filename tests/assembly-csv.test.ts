import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const source = { x: 100, y: 20, z: 5, angle: 90, fixed: true, suppressed: true }
const pin = { x: 10, y: 5, z: 2, angle: 15, parent: 1, mate: 1, spin: 30 }
const mirror = {
  x: 0,
  y: 0,
  z: 0,
  angle: 0,
  parent: 2,
  mate: 9,
  mirror_axis: 1,
  mirror_offset: 4,
  mirror_heading: 1,
}

test('placement export resolves all world origins once, including suppressed sources and mirror links', () => {
  const parts = [source, pin, mirror]
  const values = cad.placements(parts)
  assert.equal(values.length, 12)
  const expected = [100, 20, 5, 90, 95, 30, 7, 135, 95, 18, 7, 225]
  for (let i = 0; i < expected.length; i++) assert(Math.abs(values[i] - expected[i]) < 1e-8)
  assert.deepEqual(cad.placements([]), [])
  assert.throws(() => cad.placements([source, { ...pin, parent: 2 }]), /earlier instance/)
  assert.throws(() => cad.placements([source, { ...pin, spin: 185 }]), /limits/)
  assert.throws(() => cad.placements(Array(33).fill(source)), /32/)
  assert.deepEqual(cad.placements(parts), values)
})
